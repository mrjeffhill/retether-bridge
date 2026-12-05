# CLAUDE.md — Retether Bridge

Notes for Claude working in this repo. Read this first. This repo is public: keep
private or personal context out of it (project-private notes live with the maintainer).

## What this is
**Retether** is an open protocol (plus a reference bridge) that lets AI agents join
games as real co-op teammates. There's no standard for this today; PUBG Ally
(KRAFTON + NVIDIA ACE, 2026) showed the experience works but is closed and tied to
one game. Retether aims to be the open, game-agnostic version.

- This repo is **public**, Apache-2.0 (the patent grant helps adoption).
- Reference game: **Hard Fork** (sibling repo `../hard-fork`, private, UE5).
- Agents that should speak it: Hard Fork's built-in companions and any third-party agent.
- The name: an agent stays *tethered* to its user (history, values, goals) regardless
  of LLM provider, and Retether carries that same agent into a game.

**Scope rule:** this is a POC. Keep v0 minimal and avoid scope creep.

## Architecture (agreed direction)
```
[Game (UE5 client)] <--WebSocket--> [Retether bridge] <--WebSocket--> [Agent(s)]
   |  in-process, same messages               |
   +-- built-in companions                 presets: scripted sample agents (opt-in)
```
- The **bridge** is a small local process. The game and agents both connect to it.
  It can run on a different machine from the game (LAN), which is a deliberate demo.
- **Built-in companions run inside the game** (so players need no installs) and use exactly
  the same messages as external agents, over an in-process transport. No private shortcuts.
  If built-ins work, BYO agents work. An external agent can take over a built-in's slot
  (see PROTOCOL.md, "Built-in agents and takeover").
- **Presets** on the bridge are scripted sample agents, opt-in with `--preset`.
- **Fast/slow split (lesson from PUBG Ally):** the game owns reflexes (pathing,
  aiming, combat reactions). Agents send **intents** (`gather`, `follow`, `guard`,
  `scout`, `goto`, `say`, …) and receive **observations** (structured state, not
  pixels) and **events**. The protocol must tolerate 1–3 s of LLM latency.
- Memory/personality lives on the agent side, not in the game.

## Protocol v0 scope (draft; see docs/PROTOCOL.md)
Handshake/capabilities → observation stream → intent messages → chat/voice text →
events → session end. JSON over WebSocket, versioned (`"retether": "0.1"`).
Game-agnostic core and game-specific vocabularies (Hard Fork defines its own
intents/entities as an extension).

## Decisions
- Bridge language: **TypeScript/Node** (pnpm, ESM, run with `tsx`, no build step).
- Schema source of truth: **TypeScript types** in `src/protocol.ts`; docs/PROTOCOL.md explains them.
- Voice: **text-only in v0**; each side does its own STT/TTS.

## Commands
- `pnpm start` (bridge; add `--preset <name>` for a sample agent), `pnpm test` (node:test), `pnpm typecheck`.

## Working agreements
- Spec first, then the smallest bridge that lets one agent drive one Hard Fork companion.
- Never commit secrets (`.env` is ignored). This repo is public.
