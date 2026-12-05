// Test helpers: a raw protocol client (used as a fake game or a bare agent) that
// records what it receives and can wait for a particular message.

import { WebSocket } from "ws";
import { Envelope, makeEnvelope, parseEnvelope } from "../src/protocol.ts";

export class RawClient {
  readonly received: Envelope[] = [];
  private waiters: Array<{ match: (m: Envelope) => boolean; resolve: (m: Envelope) => void }> = [];
  private constructor(private readonly socket: WebSocket) {
    socket.on("message", (data) => {
      const parsed = parseEnvelope(data.toString());
      if (!parsed.ok) throw new Error(`client got a bad message: ${parsed.message}`);
      this.received.push(parsed.message);
      this.waiters = this.waiters.filter((w) => {
        if (!w.match(parsed.message)) return true;
        w.resolve(parsed.message);
        return false;
      });
    });
  }

  static async open(port: number): Promise<RawClient> {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    await new Promise<void>((resolve, reject) => {
      socket.once("open", () => resolve());
      socket.once("error", reject);
    });
    return new RawClient(socket);
  }

  /** Connects and completes the hello handshake as a game. */
  static async game(port: number, name = "Test Game"): Promise<RawClient> {
    const client = await RawClient.open(port);
    client.send("hello", { role: "game", name, game: "test", slots: ["machine-ai", "external"] });
    await client.next("hello");
    return client;
  }

  send(type: string, body: Record<string, unknown> = {}, extra: Partial<Envelope> = {}): Envelope {
    const message = makeEnvelope(type, body, extra);
    this.socket.send(JSON.stringify(message));
    return message;
  }

  sendRaw(raw: string): void {
    this.socket.send(raw);
  }

  /** Resolves with the first message (already received or arriving within the timeout) that matches. */
  next(type: string, where: (m: Envelope) => boolean = () => true, timeoutMs = 2000): Promise<Envelope> {
    const match = (m: Envelope) => m.type === type && where(m);
    const seen = this.received.find(match);
    if (seen) {
      this.received.splice(this.received.indexOf(seen), 1);
      return Promise.resolve(seen);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timed out waiting for "${type}"`)), timeoutMs);
      this.waiters.push({
        match,
        resolve: (m) => {
          clearTimeout(timer);
          this.received.splice(this.received.indexOf(m), 1);
          resolve(m);
        },
      });
    });
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.socket.readyState === WebSocket.CLOSED) return resolve();
      this.socket.once("close", () => resolve());
      this.socket.close();
    });
  }

  get closed(): Promise<number> {
    return new Promise((resolve) => {
      if (this.socket.readyState === WebSocket.CLOSED) return resolve(1000);
      this.socket.once("close", (code) => resolve(code));
    });
  }
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
