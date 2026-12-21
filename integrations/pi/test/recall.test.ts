import assert from "node:assert/strict";
import test from "node:test";

import {
  formatAutoRecallContent,
  recallFenceFor,
  shouldAutoCaptureOnSettled,
  shouldAutoRecall,
} from "../extensions/index.ts";

test("recallFenceFor chooses a delimiter longer than recalled data", () => {
  assert.equal(recallFenceFor("plain text"), "```");
  assert.equal(recallFenceFor("note contains ``` and ````"), "`````");
});

test("shouldAutoRecall skips resumed sessions that already have assistant turns or prior recalls", () => {
  assert.equal(shouldAutoRecall([]), true);
  assert.equal(
    shouldAutoRecall([{ type: "message", message: { role: "user", content: "hello" } }]),
    true,
  );
  assert.equal(
    shouldAutoRecall([{ type: "message", message: { role: "assistant", content: "hi" } }]),
    false,
  );
  assert.equal(
    shouldAutoRecall([{ type: "custom_message", customType: "basic-memory-pi", content: "prev" }]),
    false,
  );
});

test("formatAutoRecallContent prepends double newline to prevent user-prompt concatenation", () => {
  assert.equal(formatAutoRecallContent("# Basic Memory"), "\n\n# Basic Memory");
  assert.equal(formatAutoRecallContent("   "), "");
});

test("shouldAutoCaptureOnSettled throttles repeated captures between turns", () => {
  const longText = "x".repeat(600);
  const initial = [
    { type: "message", message: { role: "user", content: longText } },
    { type: "message", message: { role: "assistant", content: longText } },
  ];
  assert.equal(shouldAutoCaptureOnSettled(initial, 500), true);

  const rightAfterCapture = [
    ...initial,
    { type: "custom", customType: "basic-memory-pi", data: { kind: "capture" } },
    { type: "message", message: { role: "user", content: longText } },
    { type: "message", message: { role: "assistant", content: longText } },
  ];
  assert.equal(shouldAutoCaptureOnSettled(rightAfterCapture, 500, 8), false);

  const afterManyTurns = [
    ...rightAfterCapture,
    ...Array.from({ length: 6 }, () => ({
      type: "message",
      message: { role: "user", content: "follow-up step" },
    })),
  ];
  assert.equal(shouldAutoCaptureOnSettled(afterManyTurns, 500, 8), true);
});
