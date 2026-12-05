// Built-in agent presets. Each connects to the bridge like any external agent would.

import type { RetetherAgent } from "../agent.ts";
import { createMachineAi } from "./hardfork-machine-ai.ts";

export interface PresetContext {
  url: string;
  log: (line: string) => void;
}

export const PRESETS: Record<string, (context: PresetContext) => RetetherAgent> = {
  "hardfork.machine-ai": ({ url, log }) => createMachineAi({ url, log }),
};
