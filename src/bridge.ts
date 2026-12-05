// The Retether bridge: one game and any number of agents connect over WebSocket;
// the bridge routes messages between them.
//
// Routing rules (v0):
// - Every client starts with `hello`. The bridge answers with its own `hello`, carrying
//   the client id it assigned. Nothing else is accepted before that.
// - One game at a time. A second game replaces the first (handy when a game restarts
//   before its old socket has timed out).
// - Agent messages go to the game, stamped with `from: <agent id>`.
// - Game messages go to the agent named in `to`, or to every agent when `to` is omitted.
// - The bridge remembers each agent's `join` and replays it when a game (re)connects, so
//   agents and games can start in any order.
// - When an agent disconnects, the game receives a `leave` from it.

import { AddressInfo } from "node:net";
import { WebSocket, WebSocketServer } from "ws";
import {
  Envelope,
  ErrorCode,
  HelloBody,
  makeEnvelope,
  parseEnvelope,
  PROTOCOL_VERSION,
} from "./protocol.ts";

export interface BridgeOptions {
  /** 0 picks a free port (tests). Default 7811. */
  port?: number;
  /** Default 127.0.0.1. Use 0.0.0.0 to accept agents or games from the LAN. */
  host?: string;
  /** Clients that haven't sent `hello` by then are dropped. Default 5000 ms. */
  helloTimeoutMs?: number;
  log?: (line: string) => void;
}

export const DEFAULT_PORT = 7811;

interface Client {
  socket: WebSocket;
  id?: string;
  role?: "game" | "agent";
  name?: string;
  /** Agents: the last `join` they sent, replayed to every new game. */
  join?: Envelope;
}

export class Bridge {
  private server?: WebSocketServer;
  private game?: Client;
  private readonly agents = new Map<string, Client>();
  private nextAgentNumber = 1;
  private boundPort = 0;
  private readonly log: (line: string) => void;

  constructor(private readonly options: BridgeOptions = {}) {
    this.log = options.log ?? (() => {});
  }

  /** Starts listening; resolves with the bound port. */
  start(): Promise<number> {
    const host = this.options.host ?? "127.0.0.1";
    const port = this.options.port ?? DEFAULT_PORT;
    return new Promise((resolve, reject) => {
      const server = new WebSocketServer({ host, port });
      server.once("error", reject);
      server.once("listening", () => {
        server.off("error", reject);
        this.boundPort = (server.address() as AddressInfo).port;
        this.log(`listening on ws://${host}:${this.boundPort} (retether ${PROTOCOL_VERSION})`);
        resolve(this.boundPort);
      });
      server.on("connection", (socket) => this.accept(socket));
      this.server = server;
    });
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (!server) return;
    this.server = undefined;
    for (const socket of server.clients) socket.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  get port(): number {
    return this.boundPort;
  }

  get gameConnected(): boolean {
    return this.game !== undefined;
  }

  get agentIds(): string[] {
    return [...this.agents.keys()];
  }

  // ---- Connections -------------------------------------------------------

  private accept(socket: WebSocket): void {
    const client: Client = { socket };
    const timeout = setTimeout(() => {
      if (!client.role) {
        this.sendError(client, "hello_required", "no hello received in time");
        socket.close(4000, "hello required");
      }
    }, this.options.helloTimeoutMs ?? 5000);

    socket.on("message", (data) => this.receive(client, data.toString()));
    socket.on("close", () => {
      clearTimeout(timeout);
      this.drop(client);
    });
    socket.on("error", (error) => this.log(`socket error (${client.id ?? "new client"}): ${error.message}`));
  }

  private drop(client: Client): void {
    if (client.role === "game" && this.game === client) {
      this.game = undefined;
      this.log("game disconnected");
      this.broadcastToAgents(makeEnvelope("status", { gameConnected: false }));
    } else if (client.role === "agent" && client.id && this.agents.get(client.id) === client) {
      this.agents.delete(client.id);
      this.log(`agent ${client.id} disconnected`);
      if (client.join && this.game) {
        this.send(this.game, makeEnvelope("leave", { reason: "disconnected" }, { from: client.id }));
      }
    }
  }

  // ---- Messages ----------------------------------------------------------

  private receive(client: Client, raw: string): void {
    const parsed = parseEnvelope(raw);
    if (!parsed.ok) {
      this.sendError(client, parsed.code, parsed.message);
      return;
    }
    const message = parsed.message;

    if (!client.role) {
      if (message.type === "hello") {
        this.hello(client, message);
      } else {
        this.sendError(client, "hello_required", "send hello first", message.id);
      }
      return;
    }

    if (client.role === "game") {
      this.fromGame(message);
    } else {
      this.fromAgent(client, message);
    }
  }

  private hello(client: Client, message: Envelope): void {
    const body = message.body as Partial<HelloBody>;
    if (body.role !== "game" && body.role !== "agent") {
      this.sendError(client, "bad_message", "hello.role must be \"game\" or \"agent\"", message.id);
      return;
    }
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : body.role;
    client.role = body.role;
    client.name = name;

    if (body.role === "game") {
      const previous = this.game;
      client.id = "game";
      this.game = client;
      if (previous) {
        this.log("a new game connected; replacing the previous one");
        previous.socket.close(4001, "replaced by a new game connection");
      }
      this.log(`game connected: ${name}`);
    } else {
      client.id = `${slug(name)}-${this.nextAgentNumber++}`;
      this.agents.set(client.id, client);
      this.log(`agent connected: ${client.id}`);
    }

    const reply: HelloBody = {
      role: "bridge",
      name: "retether-bridge",
      version: PROTOCOL_VERSION,
      clientId: client.id,
      gameConnected: this.gameConnected,
    };
    this.send(client, makeEnvelope("hello", reply, { replyTo: message.id }));

    if (body.role === "game") {
      this.broadcastToAgents(makeEnvelope("status", { gameConnected: true }));
      for (const agent of this.agents.values()) {
        if (agent.join) this.send(client, agent.join);
      }
    }
  }

  private fromAgent(agent: Client, message: Envelope): void {
    if (message.type === "hello") return; // Already greeted; ignore repeats.
    const { to: _ignored, ...rest } = message;
    const stamped: Envelope = { ...rest, from: agent.id };

    if (message.type === "join") {
      agent.join = stamped;
      if (this.game) this.send(this.game, stamped);
      // No game yet: the join is replayed when one connects.
      return;
    }
    if (message.type === "leave") {
      agent.join = undefined;
    }
    if (!this.game) {
      if (message.type !== "leave") this.sendError(agent, "no_game", "no game is connected", message.id);
      return;
    }
    this.send(this.game, stamped);
  }

  private fromGame(message: Envelope): void {
    if (message.type === "hello") return;
    const stamped: Envelope = { ...message, from: "game" };

    if (message.to === undefined) {
      this.broadcastToAgents(stamped);
      return;
    }
    const agent = this.agents.get(message.to);
    if (!agent) {
      if (this.game) this.sendError(this.game, "unknown_recipient", `no agent "${message.to}"`, message.id);
      return;
    }
    if (message.type === "join_rejected") agent.join = undefined; // Don't replay a refused join.
    this.send(agent, stamped);
  }

  // ---- Sending -----------------------------------------------------------

  private broadcastToAgents(message: Envelope<unknown>): void {
    for (const agent of this.agents.values()) this.send(agent, message);
  }

  private sendError(client: Client, code: ErrorCode, text: string, replyTo?: string): void {
    this.log(`error to ${client.id ?? "new client"}: ${code}: ${text}`);
    this.send(client, makeEnvelope("error", { code, message: text }, replyTo ? { replyTo } : {}));
  }

  private send(client: Client, message: Envelope<unknown>): void {
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(JSON.stringify(message));
    }
  }
}

function slug(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s || "agent";
}

