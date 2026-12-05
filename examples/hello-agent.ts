// The smallest useful external agent: joins the game's external slot, introduces itself,
// and echoes what the player says. Run the bridge first, then:
//   pnpm example:hello [ws://host:7811]
// Swap the `hear` handler for a call to your own model to bring your own agent.

import { RetetherAgent } from "../src/agent.ts";

const url = process.argv[2] ?? "ws://127.0.0.1:7811";
const agent = new RetetherAgent({ url, name: "Hello Agent", slot: "external", log: console.log });

agent.on("joined", (joined) => {
  console.log(`joined as ${joined.entity}`);
  agent.say("Hello from outside the game. I came in over Retether.");
});
agent.on("rejected", (rejected) => console.log(`join refused: ${rejected.reason}`));
agent.on("hear", (heard) => {
  if (heard.speaker === "player") agent.say(`You said: "${heard.text}"`);
});
agent.on("event", (event) => console.log(`event: ${event.name}`));
agent.on("status", (connected) => console.log(connected ? "game connected" : "game disconnected; waiting"));

await agent.connect();
console.log(`connected to ${url} as ${agent.clientId}`);
