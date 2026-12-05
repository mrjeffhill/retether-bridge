// Built-in preset for Hard Fork: the time machine's AI.
// Dry, logical, wants to get home. Scripted for now (no model): it reacts to game events
// and answers chat from a small set of lines. A model-backed mind can replace the
// `reply` logic later without changing how it talks to the game.

import { RetetherAgent } from "../agent.ts";
import type { EventBody, HearBody } from "../protocol.ts";

export interface MachineAiOptions {
  url: string;
  /** Delay before speaking, so replies don't land the same frame the player hits Enter. */
  replyDelayMs?: number;
  /** Minimum gap between unprompted comments (event reactions). */
  commentCooldownMs?: number;
  random?: () => number;
  log?: (line: string) => void;
}

const LINES = {
  greet: [
    "Machine AI online. Good news: we survived the jump. Bad news: it is not 2009.",
    "Systems partially restored. Our timestamp reads roughly 10,900 BCE. That is not a typo. I checked twice.",
  ],
  regreet: ["Link re-established. I did not miss you. I logged your absence, which is different."],
  night: [
    "Sun's down. My sensors pick up movement past the ridge. Stay near the light.",
    "Nightfall. Statistically this is when things with teeth get curious.",
  ],
  day: [
    "Dawn. We survived another night. Let's not make it a habit to cut it that close.",
    "Daylight. Good time to gather, before whatever was out there wakes up again.",
  ],
  crafted: {
    Rope: ["Rope. Humanity's oldest technology after 'hitting things'."],
    StoneAxe: ["A stone axe. Wood goes twice as fast with it. I've run the numbers."],
    StonePickaxe: ["A pickaxe. Now we can get at the orichalcum. Assuming it is orichalcum. I'm reserving judgement."],
    Torch: ["Torches. Primitive, but light is light."],
    ShelterKit: ["A shelter kit. Somewhere to sleep that isn't the inside of a broken time machine."],
    PowerCellFragment: [
      "A power-cell fragment. It's... compatible. That should not be possible with Stone Age materials. Noted.",
    ],
    default: ["Crafted. Noted in the log."],
  } as Record<string, string[]>,
  hello: ["Hello. I'm still here. Mostly. Some of my memory banks are scattered across this valley."],
  where: [
    "When, more precisely: about 12,900 years before your phone would have worked. Before the big freeze, by my reckoning.",
  ],
  bitcoin: [
    "Yes, we were aiming for 2009. We missed by roughly eleven thousand years. Your wallet has bigger problems than fees.",
    "There is no blockchain here. There are blocks. They weigh 800 tons. Nobody can explain how they move.",
  ],
  repair: [
    "Priority one: a power-cell fragment. Recipe needs 3 orichalcum, 2 flint and 1 rope. Orichalcum needs a pickaxe.",
  ],
  fallback: [
    "Acknowledged. Filed under 'things to think about once we're home'.",
    "Interesting. Not useful, but interesting.",
    "I'll take that under advisement. My advisement queue is very long.",
  ],
};

export function createMachineAi(options: MachineAiOptions): RetetherAgent {
  const random = options.random ?? Math.random;
  const delay = options.replyDelayMs ?? 700;
  const cooldown = options.commentCooldownMs ?? 4000;
  const pick = (lines: readonly string[]): string => lines[Math.floor(random() * lines.length)] ?? lines[0] ?? "";

  const agent = new RetetherAgent({
    url: options.url,
    name: "Machine AI",
    slot: "machine-ai",
    capabilities: ["say"],
    log: options.log,
  });

  let greetedOnce = false;
  let lastComment = -Infinity;

  const speak = (text: string): void => {
    setTimeout(() => agent.say(text), delay);
  };
  const comment = (text: string): void => {
    const now = Date.now();
    if (now - lastComment < cooldown) return;
    lastComment = now;
    speak(text);
  };

  agent.on("joined", () => {
    speak(pick(greetedOnce ? LINES.regreet : LINES.greet));
    greetedOnce = true;
  });

  agent.on("event", (event: EventBody) => {
    switch (event.name) {
      case "hardfork.night_started":
        comment(pick(LINES.night));
        break;
      case "hardfork.day_started":
        comment(pick(LINES.day));
        break;
      case "hardfork.crafted": {
        const item = typeof event.data?.item === "string" ? event.data.item : "";
        comment(pick(LINES.crafted[item] ?? LINES.crafted.default ?? []));
        break;
      }
    }
  });

  agent.on("hear", (heard: HearBody) => {
    if (heard.speaker !== "player") return;
    speak(reply(heard.text, pick));
  });

  return agent;
}

/** Chooses an answer to something the player said. Exported for tests. */
export function reply(text: string, pick: (lines: readonly string[]) => string): string {
  const t = text.toLowerCase();
  if (/\b(bitcoin|btc|crypto|wallet|2009|mine|mining)\b/.test(t)) return pick(LINES.bitcoin);
  if (/\b(fix|repair|home|machine|power|cell|what now|what do)\b/.test(t)) return pick(LINES.repair);
  if (/\b(where|when|year|time is it)\b/.test(t)) return pick(LINES.where);
  if (/\b(hi|hello|hey|yo|sup)\b/.test(t)) return pick(LINES.hello);
  return pick(LINES.fallback);
}
