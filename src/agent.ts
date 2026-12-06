// A small client for writing Retether agents. The bridge's built-in presets use it too,
// over a real WebSocket, so they get no shortcuts an external agent wouldn't have.

import { EventEmitter } from "node:events";
import { WebSocket } from "ws";
import {
  Envelope,
  EventBody,
  HearBody,
  HelloBody,
  IntentBody,
  IntentStatusBody,
  JoinBody,
  JoinedBody,
  JoinRejectedBody,
  makeEnvelope,
  ObserveBody,
  parseEnvelope,
  SayBody,
  StatusBody,
} from "./protocol.ts";

export interface AgentOptions {
  /** Bridge address, e.g. ws://127.0.0.1:7811. */
  url: string;
  /** Display name, shown in the game. */
  name: string;
  /** Companion slot to ask for. The game picks one if omitted. */
  slot?: string;
  capabilities?: string[];
  /** Retry after the connection drops (ms). 0 turns reconnecting off. Default 2000. */
  reconnectMs?: number;
  log?: (line: string) => void;
}

export interface AgentEvents {
  joined: [body: JoinedBody];
  rejected: [body: JoinRejectedBody];
  hear: [body: HearBody, message: Envelope];
  event: [body: EventBody, message: Envelope];
  observe: [body: ObserveBody, message: Envelope];
  intent_status: [body: IntentStatusBody, message: Envelope];
  status: [gameConnected: boolean];
  /** Every message, including the ones above. */
  message: [message: Envelope];
  disconnected: [];
}

export class RetetherAgent extends EventEmitter<AgentEvents> {
  clientId?: string;
  /** Set while the game has granted this agent a companion slot. */
  joined?: JoinedBody;
  gameConnected = false;
  /** The latest observation from the game. */
  lastObservation?: ObserveBody;

  private socket?: WebSocket;
  private closing = false;
  private readonly log: (line: string) => void;

  constructor(readonly options: AgentOptions) {
    super();
    this.log = options.log ?? (() => {});
  }

  /** Connects, says hello, and asks to join. Resolves once the bridge has answered hello. */
  connect(): Promise<void> {
    this.closing = false;
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(this.options.url);
      this.socket = socket;
      let greeted = false;

      socket.on("open", () => {
        const hello: HelloBody = { role: "agent", name: this.options.name, capabilities: this.options.capabilities ?? ["say"] };
        socket.send(JSON.stringify(makeEnvelope("hello", hello)));
      });
      socket.on("message", (data) => {
        const parsed = parseEnvelope(data.toString());
        if (!parsed.ok) {
          this.log(`ignoring bad message: ${parsed.message}`);
          return;
        }
        if (!greeted && parsed.message.type === "hello") {
          greeted = true;
          resolve();
        }
        this.handle(parsed.message);
      });
      socket.on("error", (error) => {
        if (!greeted) reject(error);
        else this.log(`socket error: ${error.message}`);
      });
      socket.on("close", () => {
        this.joined = undefined;
        this.gameConnected = false;
        this.emit("disconnected");
        const retry = this.options.reconnectMs ?? 2000;
        if (greeted && !this.closing && retry > 0) {
          setTimeout(() => this.connect().catch((e: Error) => this.log(`reconnect failed: ${e.message}`)), retry);
        }
      });
    });
  }

  close(): void {
    this.closing = true;
    this.socket?.close(1000, "agent closed");
  }

  /** Says a line; `emote` (one of the `emotes` the game listed in `joined`) shows it on the companion's body. */
  say(text: string, emote?: string): void {
    const body: SayBody = emote ? { text, emote } : { text };
    this.send("say", body);
  }

  /** Sends an intent; returns its id so `intent_status` replies can be matched (`replyTo`). */
  intent(action: string, args?: Record<string, unknown>): string {
    const body: IntentBody = args ? { action, args } : { action };
    return this.send("intent", body);
  }

  leave(reason?: string): void {
    this.send("leave", reason ? { reason } : {});
  }

  send<B>(type: string, body: B): string {
    const message = makeEnvelope(type, body);
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
    return message.id;
  }

  private handle(message: Envelope): void {
    this.emit("message", message);
    const body = message.body;
    switch (message.type) {
      case "hello": {
        const hello = body as unknown as HelloBody;
        this.clientId = hello.clientId;
        this.gameConnected = hello.gameConnected === true;
        const join: JoinBody = { name: this.options.name, ...(this.options.slot ? { slot: this.options.slot } : {}) };
        this.send("join", join);
        break;
      }
      case "status":
        this.gameConnected = (body as unknown as StatusBody).gameConnected;
        if (!this.gameConnected) this.joined = undefined;
        this.emit("status", this.gameConnected);
        break;
      case "joined":
        this.joined = body as unknown as JoinedBody;
        this.emit("joined", this.joined);
        break;
      case "join_rejected":
        this.emit("rejected", body as unknown as JoinRejectedBody);
        break;
      case "hear":
        this.emit("hear", body as unknown as HearBody, message);
        break;
      case "event":
        this.emit("event", body as unknown as EventBody, message);
        break;
      case "observe":
        this.lastObservation = body;
        this.emit("observe", body, message);
        break;
      case "intent_status":
        this.emit("intent_status", body as unknown as IntentStatusBody, message);
        break;
      case "error":
        this.log(`bridge error: ${JSON.stringify(body)}`);
        break;
    }
  }
}
