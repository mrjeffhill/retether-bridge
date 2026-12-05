import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Bridge } from "../src/bridge.ts";
import { createMachineAi, reply } from "../src/presets/hardfork-machine-ai.ts";
import { RawClient } from "./helpers.ts";

let bridge: Bridge;
let port: number;

before(async () => {
  bridge = new Bridge({ port: 0 });
  port = await bridge.start();
});
after(() => bridge.stop());

const first = (lines: readonly string[]) => lines[0] ?? "";

test("machine AI joins its slot over the protocol, greets, reacts and answers", async () => {
  const game = await RawClient.game(port);
  const ai = createMachineAi({ url: `ws://127.0.0.1:${port}`, replyDelayMs: 0, commentCooldownMs: 0, random: () => 0 });
  await ai.connect();

  const join = await game.next("join");
  assert.equal(join.body.slot, "machine-ai");
  assert.equal(join.body.name, "Machine AI");
  game.send("joined", { slot: "machine-ai", entity: "companion.machine-ai", name: "Machine AI" }, { to: join.from });

  const greeting = await game.next("say");
  assert.match(String(greeting.body.text), /not 2009/);

  game.send("event", { name: "hardfork.night_started" });
  assert.match(String((await game.next("say")).body.text), /Stay near the light/);

  game.send("event", { name: "hardfork.crafted", data: { item: "PowerCellFragment", count: 1 } });
  assert.match(String((await game.next("say")).body.text), /power-cell fragment/);

  game.send("hear", { speaker: "player", text: "how do we get home?" });
  assert.match(String((await game.next("say")).body.text), /orichalcum/);

  ai.close();
  await game.close();
});

test("machine AI doesn't answer itself or other companions", async () => {
  const game = await RawClient.game(port);
  const ai = createMachineAi({ url: `ws://127.0.0.1:${port}`, replyDelayMs: 0, random: () => 0 });
  await ai.connect();
  const join = await game.next("join");
  game.send("joined", { slot: "machine-ai", entity: "companion.machine-ai", name: "Machine AI" }, { to: join.from });
  await game.next("say"); // greeting

  game.send("hear", { speaker: "companion.scribe", text: "hello" });
  await assert.rejects(game.next("say", () => true, 300));

  ai.close();
  await game.close();
});

test("reply picks a topic from keywords", () => {
  assert.match(reply("are we in 2009??", first), /2009/);
  assert.match(reply("Where are we", first), /12,900 years/);
  assert.match(reply("hey", first), /Hello/);
  assert.match(reply("the weather is nice", first), /Acknowledged/);
});
