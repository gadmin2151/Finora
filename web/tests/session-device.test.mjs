import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionDevice } from "../src/sessionDevice.ts";
import { parseServerTimestamp } from "../src/serverTime.ts";

test("device names distinguish Android and overlapping browser user agents", () => {
  const chromium = "Mozilla/5.0 (Windows NT 10.0) Chrome/132.0 Safari/537.36";
  assert.equal(sessionDevice(chromium), "Chrome · Windows");
  assert.equal(sessionDevice(chromium + " Edg/132"), "Edge · Windows");
  assert.equal(sessionDevice(chromium + " OPR/115"), "Opera · Windows");
  assert.equal(
    sessionDevice(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18 like Mac OS X) FxiOS/134 Safari/605.1",
    ),
    "Firefox · iPhone",
  );
  assert.equal(
    sessionDevice(
      "Mozilla/5.0 (Linux; Android 15) Chrome/133 SamsungBrowser/27 Safari/537.36",
    ),
    "Samsung Internet · Android",
  );
  assert.equal(sessionDevice("Finora-Android/1.0"), "Finora · Android");
  assert.equal(sessionDevice("Unknown"), "");
});

test("optional expiry and zone-less server timestamps work across API versions", () => {
  for (const value of [undefined, null, "", "invalid"])
    assert.equal(parseServerTimestamp(value), null);
  const utc = "2026-12-15T11:00:00.000Z";
  for (const value of [
    "2026-12-15T11:00:00",
    utc,
    "2026-12-15T13:00:00+02:00",
  ]) {
    assert.equal(parseServerTimestamp(value).toISOString(), utc);
  }
});
