# Retether Protocol — v0 draft

> Status: outline only. Nothing here is final.

## Roles
- **Game**: owns the world, simulation, and reflexes (movement, aiming, pathing).
- **Agent**: owns reasoning, personality, memory, and conversation.
- **Bridge**: routes messages, hosts built-in agent presets, and may run on another machine.

## Transport
JSON messages over WebSocket. Every message has:
```json
{ "retether": "0.1", "type": "<message type>", "id": "<uuid>", "ts": 0, "body": {} }
```

## Lifecycle (draft)
1. `hello`: each side announces its identity, protocol version, and capabilities.
2. `join`: the agent claims a companion slot; the game assigns an entity.
3. `observe`: the game sends periodic structured state (self, nearby entities, inventory,
   objectives, time of day) plus a game-defined vocabulary.
4. `intent`: the agent sends high-level actions (`follow`, `goto`, `gather`, `guard`,
   `scout`, `use`, `stop`). The game executes them with its own reflex layer.
5. `intent_status`: the game reports `accepted | progress | done | failed(reason)`.
6. `event`: the game pushes notable moments (damage, enemy spotted, player spoke, quest update).
7. `say` / `hear`: chat in both directions (text in v0; voice optional later).
8. `leave`: the session ends; the agent persists its own memory.

## Design rules
- No pixels and no frame-level control. Intents must still make sense after 1–3 s of latency.
- Games extend the core with namespaced vocabularies (e.g. `hardfork.gather`).
- Built-in companions use the same messages as external agents.
- The agent's memory and identity stay with the agent, not the game.

## Open questions
- Observation cadence: push on change, fixed rate, or agent-requested?
- Auth/trust for agents connecting over LAN or the internet.
- Voice: carry audio, or require each side to do its own STT/TTS?
- How much the game may veto or override an agent's intents.
