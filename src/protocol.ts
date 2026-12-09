// Retether protocol v0.1: message envelope and core message bodies.
// These types are the source of truth for v0; docs/PROTOCOL.md describes them in prose.

import { randomUUID } from "node:crypto";

export const PROTOCOL_VERSION = "0.1";

export type Role = "game" | "agent" | "bridge";

/** Every message on the wire. `from`/`to` are client ids assigned by the bridge. */
export interface Envelope<B = Record<string, unknown>> {
  retether: string;
  type: string;
  id: string;
  ts: number;
  /** Set by the bridge on everything it forwards; senders may omit it. */
  from?: string;
  /** Game -> agent addressing. Omitted means "every agent". */
  to?: string;
  /** Id of the message this one answers, when there is one. */
  replyTo?: string;
  body: B;
}

// ---- Core message bodies -------------------------------------------------

/** First message from every client, and the bridge's answer to it. */
export interface HelloBody {
  role: Role;
  name: string;
  /** Free-form client version, e.g. "hard-fork 0.1". */
  version?: string;
  capabilities?: string[];
  /** Games: their namespace for game-specific vocabulary, e.g. "hardfork". */
  game?: string;
  /** Games: the companion slots they offer. */
  slots?: string[];
  /** Games: the event names and intent actions they understand. */
  vocabulary?: { events?: string[]; intents?: string[] };
  /** Bridge reply only: the id the bridge assigned to this client. */
  clientId?: string;
  /** Bridge reply only. */
  gameConnected?: boolean;
}

/** Agent -> game: claim a companion slot. */
export interface JoinBody {
  name: string;
  slot?: string;
}

/** Game -> agent: the slot was granted. */
export interface JoinedBody {
  slot: string;
  entity: string;
  name: string;
  /** What the companion's body can show with a line (`say`'s `emote`), e.g. ["happy", "shrug", "wave"]. */
  emotes?: string[];
  /** The game's name, for the agent to say where it is ("Hard Fork"). */
  game?: string;
  /**
   * The slot's role, in words, for an agent that brings its own mind: the world, the companion's part in it,
   * what it can do (the intents and their args) and, if the game has one, a reply format. Markdown. The
   * agent plays the role in its own character.
   */
  brief?: string;
}

/** Game -> agent: the slot was refused. */
export interface JoinRejectedBody {
  reason: string;
}

/** Agent -> game: the companion speaks. */
export interface SayBody {
  text: string;
  /** How the body shows the line: one of `joined`'s `emotes`. Games ignore ones they don't have. */
  emote?: string;
}

/** Game -> agents: someone in the game spoke. */
export interface HearBody {
  speaker: string;
  text: string;
}

/** Game -> agents: something notable happened. Names are namespaced, e.g. "hardfork.night_started". */
export interface EventBody {
  name: string;
  data?: Record<string, unknown>;
  /** The event in words for this agent, as the game would show it ("Night has fallen."). Absent when it isn't worth a remark. */
  text?: string;
  /** How much it matters: "key" (worth a word now), "minor" (only now and then). Absent: ordinary. */
  weight?: "key" | "minor";
}

/**
 * Game -> agents: structured world state. The shape is game-defined. Two optional fields have a meaning
 * any agent can use without knowing the game: `hud`, the agent's HUD as text (what the player's HUD would
 * show it), and `initiative`, what it could usefully do on its own right now (empty: nothing, or not now).
 */
export type ObserveBody = Record<string, unknown> & { hud?: string; initiative?: string };

/** Agent -> game: a high-level action for the game's reflex layer to carry out. */
export interface IntentBody {
  action: string;
  args?: Record<string, unknown>;
}

export type IntentStatus = "accepted" | "progress" | "done" | "failed";

/** Game -> agent: progress on an intent. `replyTo` on the envelope names the intent. */
export interface IntentStatusBody {
  status: IntentStatus;
  /** Why it failed, e.g. "no Wood nearby" or "superseded". */
  reason?: string;
  /** Progress or result, e.g. "Wood 2/3". */
  detail?: string;
}

/** Either side: the session (or this agent's part in it) is ending. */
export interface LeaveBody {
  reason?: string;
}

/** Bridge -> agents: whether a game is connected right now. */
export interface StatusBody {
  gameConnected: boolean;
}

/** Bridge -> any client: something it sent could not be handled. */
export interface ErrorBody {
  code: ErrorCode;
  message: string;
}

export type ErrorCode =
  | "bad_message"
  | "unsupported_version"
  | "hello_required"
  | "no_game"
  | "unknown_recipient";

// ---- Helpers -------------------------------------------------------------

export function makeEnvelope<B>(type: string, body: B, extra: Partial<Envelope<B>> = {}): Envelope<B> {
  return { retether: PROTOCOL_VERSION, type, id: randomUUID(), ts: Date.now(), body, ...extra };
}

/** Protocol versions are compatible when their major parts match ("0.1" and "0.3" are; "1.0" is not). */
export function isCompatibleVersion(version: string): boolean {
  return version.split(".")[0] === PROTOCOL_VERSION.split(".")[0];
}

export type ParseResult =
  | { ok: true; message: Envelope }
  | { ok: false; code: ErrorCode; message: string };

/** Parses and validates one wire message. Never throws. */
export function parseEnvelope(raw: string): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, code: "bad_message", message: "not valid JSON" };
  }
  if (!isObject(value)) {
    return { ok: false, code: "bad_message", message: "message must be a JSON object" };
  }
  if (typeof value.retether !== "string") {
    return { ok: false, code: "bad_message", message: "missing \"retether\" version" };
  }
  if (!isCompatibleVersion(value.retether)) {
    return {
      ok: false,
      code: "unsupported_version",
      message: `protocol ${value.retether} is not compatible with ${PROTOCOL_VERSION}`,
    };
  }
  if (typeof value.type !== "string" || value.type.length === 0) {
    return { ok: false, code: "bad_message", message: "missing \"type\"" };
  }
  if (value.body !== undefined && !isObject(value.body)) {
    return { ok: false, code: "bad_message", message: "\"body\" must be an object" };
  }
  for (const key of ["id", "from", "to", "replyTo"] as const) {
    if (value[key] !== undefined && typeof value[key] !== "string") {
      return { ok: false, code: "bad_message", message: `"${key}" must be a string` };
    }
  }
  const message: Envelope = {
    retether: value.retether,
    type: value.type,
    id: typeof value.id === "string" ? value.id : randomUUID(),
    ts: typeof value.ts === "number" ? value.ts : Date.now(),
    body: (value.body as Record<string, unknown> | undefined) ?? {},
  };
  // Only copy addressing that is present, so a parsed message equals what was sent.
  if (typeof value.from === "string") message.from = value.from;
  if (typeof value.to === "string") message.to = value.to;
  if (typeof value.replyTo === "string") message.replyTo = value.replyTo;
  return { ok: true, message };
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
