/**
 * @file zoomToSelectionOption.test.js
 * @brief Timeline option interaction.zoomToSelection: zoom to records selected in another module (2026-12-05).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { TimelineApplication } from "../src/core/TimelineApplication.js";
import { normalizeTimelineConfigurationSettings } from "../src/ui/config/timelineConfigurationSchema.js";

/** A timeline application without a view: the engine records its selection options. */
function timelineWith(interaction) {
  const app = Object.create(TimelineApplication.prototype);
  const calls = [];
  app.config = { interaction };
  app.engine = { setSelection: async (ids, options) => calls.push(options.zoom) };
  return { app, calls };
}

test("an external selection zooms only with the option", async () => {
  const on = timelineWith({ zoomToSelection: true });
  await on.app.setSelection([3], { external: true });
  await on.app.setSelection([3]);
  await on.app.setSelection([3], { zoom: true });
  assert.deepEqual(on.calls, [true, false, true]);
  const off = timelineWith({ zoomToSelection: false });
  await off.app.setSelection([3], { external: true });
  assert.deepEqual(off.calls, [false]);
});

test("the option has its default and is kept", () => {
  assert.equal(normalizeTimelineConfigurationSettings({}).options.interaction.zoomToSelection, false);
  assert.equal(normalizeTimelineConfigurationSettings({ options: { interaction: { zoomToSelection: true } } })
    .options.interaction.zoomToSelection, true);
});
