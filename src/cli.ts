#!/usr/bin/env -S npx tsx
// retether-bridge [--port 7811] [--host 127.0.0.1] [--preset <name>]... [--no-presets]
//
// Starts the bridge and, by default, the built-in presets. `--preset` (repeatable) picks
// which ones; `--no-presets` runs a bare bridge for external agents only.

import { parseArgs } from "node:util";
import type { RetetherAgent } from "./agent.ts";
import { Bridge, DEFAULT_PORT } from "./bridge.ts";
import { PRESETS } from "./presets/index.ts";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: String(DEFAULT_PORT) },
    host: { type: "string", default: "127.0.0.1" },
    preset: { type: "string", multiple: true },
    "no-presets": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help) {
  console.log(`usage: retether-bridge [--port ${DEFAULT_PORT}] [--host 127.0.0.1] [--preset <name>]... [--no-presets]
presets: ${Object.keys(PRESETS).join(", ")}
--host 0.0.0.0 accepts games and agents from the LAN (no authentication in v0: trusted networks only).`);
  process.exit(0);
}

const log = (scope: string) => (line: string) => console.log(`${new Date().toISOString().slice(11, 19)} [${scope}] ${line}`);

const bridge = new Bridge({ port: Number(values.port), host: values.host, log: log("bridge") });
const port = await bridge.start();

const names = values["no-presets"] ? [] : (values.preset ?? Object.keys(PRESETS));
const agents: RetetherAgent[] = [];
for (const name of names) {
  const factory = PRESETS[name];
  if (!factory) {
    console.error(`unknown preset "${name}"; known: ${Object.keys(PRESETS).join(", ")}`);
    process.exit(1);
  }
  // Presets dial in through the loopback address, the same way an external agent would.
  const agent = factory({ url: `ws://127.0.0.1:${port}`, log: log(name) });
  await agent.connect();
  agents.push(agent);
}

const shutdown = async (): Promise<void> => {
  for (const agent of agents) agent.close();
  await bridge.stop();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
