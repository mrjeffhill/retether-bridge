import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Bridge } from "../src/bridge.ts";
import { RawClient, sleep } from "./helpers.ts";

let bridge: Bridge;
let port: number;

before(async () => {
  bridge = new Bridge({ port: 0, helloTimeoutMs: 300 });
  port = await bridge.start();
});
after(() => bridge.stop());

async function agent(name: string): Promise<{ client: RawClient; id: string }> {
  const client = await RawClient.open(port);
  client.send("hello", { role: "agent", name });
  const hello = await client.next("hello");
  return { client, id: String(hello.body.clientId) };
}

test("hello is answered with an assigned id and the game's status", async () => {
  const a = await agent("Scribe of Thoth");
  assert.match(a.id, /^scribe-of-thoth-\d+$/);
  await a.client.close();
});

test("messages before hello are refused, and silent clients are dropped", async () => {
  const client = await RawClient.open(port);
  client.send("say", { text: "too early" });
  const error = await client.next("error");
  assert.equal(error.body.code, "hello_required");
  assert.equal(await client.closed, 4000);
});

test("agent messages reach the game stamped with the agent's id; replies reach the agent", async () => {
  const game = await RawClient.game(port);
  const a = await agent("Machine AI");

  const join = a.client.send("join", { name: "Machine AI", slot: "machine-ai" });
  const forwarded = await game.next("join");
  assert.equal(forwarded.from, a.id);
  assert.equal(forwarded.id, join.id);

  game.send("joined", { slot: "machine-ai", entity: "companion.machine-ai", name: "Machine AI", emotes: ["happy", "wave"] }, { to: a.id });
  const joined = await a.client.next("joined");
  assert.equal(joined.from, "game");
  assert.equal(joined.body.entity, "companion.machine-ai");
  assert.deepEqual(joined.body.emotes, ["happy", "wave"]);

  a.client.send("say", { text: "Hello.", emote: "wave" });
  const said = await game.next("say");
  assert.equal(said.from, a.id);
  assert.equal(said.body.text, "Hello.");
  assert.equal(said.body.emote, "wave");

  await a.client.close();
  await game.close();
});

test("game messages without `to` reach every agent", async () => {
  const game = await RawClient.game(port);
  const a = await agent("A");
  const b = await agent("B");

  game.send("event", { name: "hardfork.night_started" });
  for (const client of [a.client, b.client]) {
    const event = await client.next("event");
    assert.equal(event.body.name, "hardfork.night_started");
  }

  game.send("say", { text: "only for b" }, { to: "nobody-99" });
  const error = await game.next("error");
  assert.equal(error.body.code, "unknown_recipient");

  await Promise.all([a.client.close(), b.client.close(), game.close()]);
});

test("joins sent before the game connects are replayed to it; agents hear about the game", async () => {
  const a = await agent("Early Bird");
  a.client.send("join", { name: "Early Bird" });
  a.client.send("say", { text: "anyone?" });
  const noGame = await a.client.next("error");
  assert.equal(noGame.body.code, "no_game");

  const game = await RawClient.game(port);
  const replayed = await game.next("join");
  assert.equal(replayed.from, a.id);
  const status = await a.client.next("status");
  assert.equal(status.body.gameConnected, true);

  await game.close();
  const gone = await a.client.next("status", (m) => m.body.gameConnected === false);
  assert.ok(gone);

  // A restarted game gets the join again.
  const game2 = await RawClient.game(port);
  assert.equal((await game2.next("join")).from, a.id);

  await a.client.close();
  await game2.close();
});

test("a refused join isn't replayed", async () => {
  const game = await RawClient.game(port);
  const a = await agent("Pushy");
  a.client.send("join", { name: "Pushy", slot: "machine-ai" });
  await game.next("join");
  game.send("join_rejected", { reason: "slot taken" }, { to: a.id });
  await a.client.next("join_rejected");
  await game.close();

  const game2 = await RawClient.game(port);
  await sleep(100);
  assert.equal(game2.received.filter((m) => m.type === "join").length, 0);
  await Promise.all([a.client.close(), game2.close()]);
});

test("the game hears `leave` when a joined agent disconnects", async () => {
  const game = await RawClient.game(port);
  const a = await agent("Leaver");
  a.client.send("join", { name: "Leaver" });
  await game.next("join");
  await a.client.close();
  const leave = await game.next("leave");
  assert.equal(leave.from, a.id);
  assert.equal(leave.body.reason, "disconnected");
  await game.close();
});

test("a second game replaces the first", async () => {
  const first = await RawClient.game(port, "First");
  const second = await RawClient.game(port, "Second");
  assert.equal(await first.closed, 4001);
  assert.ok(bridge.gameConnected);
  await second.close();
});

test("bad JSON gets an error, not a dropped connection", async () => {
  const game = await RawClient.game(port);
  game.sendRaw("{nope");
  const error = await game.next("error");
  assert.equal(error.body.code, "bad_message");
  game.send("event", { name: "still.alive" });
  await game.close();
});
