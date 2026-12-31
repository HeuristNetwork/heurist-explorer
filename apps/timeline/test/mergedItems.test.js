/**
 * @file mergedItems.test.js
 * @brief Compact mode of the timeline (*Merge close items*, plan 44 D): selection and text of merged items.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { clusterDates, expandClusters } from "../src/engine/vis/mergedItems.js";
import { normalizeTimelineConfigurationSettings } from "../src/ui/config/timelineConfigurationSchema.js";

const cluster = (id, items) => ({ id, data: { uiItems: items.map((item) => ({ id: item })) } });

test("compact mode is off by default and is kept when set", () => {
  assert.equal(normalizeTimelineConfigurationSettings({}).options.timeline.compact, false);
  assert.equal(normalizeTimelineConfigurationSettings({ options: { timeline: { compact: true } } }).options.timeline.compact, true);
});

test("a merged item stands for all its items, other items stay", () => {
  const clusters = [cluster("c1", ["a", "b"]), cluster("c2", ["d", "e"])];
  assert.deepEqual(expandClusters(["c1"], clusters), ["a", "b"]);
  assert.deepEqual(expandClusters(["x", "c2"], clusters), ["x", "d", "e"]);
  assert.deepEqual(expandClusters(["x"], []), ["x"]);
});

test("Ctrl + click on a merged item: a part selected before is completed, all selected are taken out", () => {
  const clusters = [cluster("c1", ["a", "b"])];
  assert.deepEqual(expandClusters(["x", "a", "c1"], clusters), ["x", "a", "b"]);
  assert.deepEqual(expandClusters(["x", "a", "b", "c1"], clusters), ["x"]);
});

test("the tooltip has the first and last date", () => {
  const at = (year) => new Date(year, 5, 15).getTime();
  assert.equal(clusterDates({ min: at(1347), max: at(1352) }), "Jun 1347 – Jun 1352");
  assert.equal(clusterDates({ min: at(1300), max: at(1700) }), "1300 – 1700");
  assert.equal(clusterDates({ min: at(1350), max: at(1350) }), "1350");
  assert.equal(clusterDates({ min: Number.NaN, max: 1 }), "");
});
