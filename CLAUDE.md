# CLAUDE.md — Retether Bridge

Notes for Claude when Jeff opens this repo. Read this first.

## What this is
**Retether** is an open protocol (plus a reference bridge) that lets AI agents join
games as real co-op teammates. There's no standard for this today; PUBG Ally
(KRAFTON + NVIDIA ACE, 2026) showed the experience works but is closed and tied to
one game. Retether aims to be the open, game-agnostic version.

- This repo is **public**, Apache-2.0 (the patent grant helps adoption).
- Reference game: **Hard Fork** (sibling repo `../hard-fork`, private, UE5).
- Agents that should speak it: Hard Fork's built-in companions, and later
  Jeff's **Bitsy** (bitsy-studio) plus any third-party agent.
- The name ties back to Bitsy's core idea: the agent is *tethered* to its user
  (history, values, goals) regardless of LLM provider, and Retether carries that
  same agent into a game.

**Priority rule:** Bitsy Studio comes first; this is a POC. Keep v0 minimal and
avoid scope creep.

## Architecture (agreed direction)
```
[Game (UE5 client)] <--WebSocket--> [Retether bridge] <--WebSocket--> [Agent(s)]
                                         |
                                  presets: built-in companions
                                  (persona + voice + model: local LM Studio/Ollama or cloud)
```
- The **bridge** is a small local process. The game and agents both connect to it.
  It can run on a different machine from the game (LAN), which is a deliberate demo.
- **Built-in companions are presets on the bridge** and use exactly the same protocol
  as external agents. No private shortcuts. If built-ins work, BYO agents work.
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

## Open decisions (ask Jeff before choosing)
- Bridge implementation language: TypeScript/Node vs. Python. Jeff is fluent in both;
  Bitsy's stack may tip it. `.gitignore` covers both for now.
- Schema format: JSON Schema vs. TypeScript types as the source of truth.
- Voice: text-only in v0, or carry STT/TTS through the bridge?

## Working agreements
- Jeff: ~27 yrs engineering, AI engineer / full-stack architect. Skip basics.
- Spec first, then the smallest bridge that lets one agent drive one Hard Fork companion.
- Never commit secrets (`.env` is ignored). This repo is public.
