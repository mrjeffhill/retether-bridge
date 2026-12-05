# Retether

**An open protocol for bringing your AI agent into games as a co-op teammate.**

Games are starting to ship AI teammates, but each one is locked to its own game and
its own character. Retether turns that around: you bring *your* agent, the one that
already knows you, and it joins your game through a common protocol.

- **Game-agnostic core:** handshake, observations, intents, chat, and events over WebSocket
- **Fast/slow split:** the game handles reflexes, and the agent decides what to do and says why
- **Latency-tolerant:** designed around LLM response times, not frame times
- **Local-first:** works with local models (LM Studio, Ollama) or cloud models
- **Built-ins are just agents:** a game's own companions speak the same protocol as yours

**Status:** v0.1 draft, with a working reference bridge. The reference game is *Hard Fork*,
a UE5 survival/crafting proof of concept.

See [docs/PROTOCOL.md](docs/PROTOCOL.md) for the draft spec.

## Quick start
Requires Node 20+ and pnpm.
```sh
pnpm install
pnpm start                     # bridge on ws://127.0.0.1:7811, plus the built-in presets
pnpm start --no-presets        # bridge only, for your own agents
pnpm start --host 0.0.0.0      # accept games/agents from the LAN (no auth in v0)
pnpm example:hello             # a minimal external agent (examples/hello-agent.ts)
pnpm test
```

## Writing an agent
```ts
import { RetetherAgent } from "./src/agent.ts";

const agent = new RetetherAgent({ url: "ws://127.0.0.1:7811", name: "My Agent", slot: "external" });
agent.on("joined", () => agent.say("Reporting in."));
agent.on("hear", (heard) => { /* ask your model, then */ agent.say("..."); });
agent.on("event", (event) => { /* e.g. hardfork.night_started */ });
await agent.connect();
```
Any language works: an agent is just a WebSocket client sending the JSON messages in the spec.

## Layout
- `src/protocol.ts`: message types and envelope helpers (source of truth for v0)
- `src/bridge.ts`: the router
- `src/agent.ts`: client for writing agents (the built-in presets use it too)
- `src/presets/`: built-in companions (e.g. Hard Fork's machine AI, scripted for now)

## License
Apache-2.0
