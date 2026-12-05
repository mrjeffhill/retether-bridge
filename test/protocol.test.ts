import assert from "node:assert/strict";
import { test } from "node:test";
import { isCompatibleVersion, makeEnvelope, parseEnvelope, PROTOCOL_VERSION } from "../src/protocol.ts";

test("makeEnvelope round-trips through parseEnvelope", () => {
  const sent = makeEnvelope("say", { text: "hi" }, { to: "agent-1" });
  const parsed = parseEnvelope(JSON.stringify(sent));
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.message, sent);
  assert.equal(parsed.message.retether, PROTOCOL_VERSION);
});

test("parseEnvelope fills in missing id, ts and body", () => {
  const parsed = parseEnvelope(JSON.stringify({ retether: "0.1", type: "leave" }));
  assert.ok(parsed.ok);
  assert.equal(typeof parsed.message.id, "string");
  assert.equal(typeof parsed.message.ts, "number");
  assert.deepEqual(parsed.message.body, {});
});

test("parseEnvelope rejects malformed messages without throwing", () => {
  const cases: Array<[string, string]> = [
    ["not json", "bad_message"],
    ["[1,2]", "bad_message"],
    [JSON.stringify({ type: "say" }), "bad_message"],
    [JSON.stringify({ retether: "0.1" }), "bad_message"],
    [JSON.stringify({ retether: "0.1", type: "say", body: "text" }), "bad_message"],
    [JSON.stringify({ retether: "0.1", type: "say", to: 5 }), "bad_message"],
    [JSON.stringify({ retether: "1.0", type: "say" }), "unsupported_version"],
  ];
  for (const [raw, code] of cases) {
    const parsed = parseEnvelope(raw);
    assert.equal(parsed.ok, false, raw);
    if (!parsed.ok) assert.equal(parsed.code, code, raw);
  }
});

test("versions with the same major part are compatible", () => {
  assert.ok(isCompatibleVersion("0.1"));
  assert.ok(isCompatibleVersion("0.9"));
  assert.ok(!isCompatibleVersion("1.0"));
});
