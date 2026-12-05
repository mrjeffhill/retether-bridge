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

**Status:** early design (v0 draft). The reference game is *Hard Fork*, a UE5
survival/crafting proof of concept.

See [docs/PROTOCOL.md](docs/PROTOCOL.md) for the draft spec.

## License
Apache-2.0
