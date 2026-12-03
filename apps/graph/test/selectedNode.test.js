/**
 * @file selectedNode.test.js
 * @brief The look of a selected graph node (review item 9, 2026-12-03).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { SELECTED_NODE_COLOR, chosenLabel, chosenNode } from "../src/engine/visnetwork/VisNetworkAdapter.js";

test("a selected node: red border and glow, bigger, bold label", () => {
  const values = { borderColor: "#2b7ce9", borderWidth: 1, size: 20, shadow: false };
  chosenNode(values, 1, true, false);
  assert.equal(values.borderColor, SELECTED_NODE_COLOR);
  assert.equal(values.borderWidth, 4);
  assert.equal(values.size, 26);
  assert.equal(values.shadow, true);
  const label = {};
  chosenLabel(label, 1, true);
  assert.equal(label.mod, "bold");
});

test("a hovered node keeps its colour, a wider border", () => {
  const values = { borderColor: "#2b7ce9", borderWidth: 1, size: 20 };
  chosenNode(values, 1, false, true);
  assert.deepEqual(values, { borderColor: "#2b7ce9", borderWidth: 2, size: 20 });
});
