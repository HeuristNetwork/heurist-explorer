/**
 * @file timelineLimits.test.js
 * @brief Scroll / zoom limits, record type icon, record limit and zoom to extent of the timeline settings (2026-12-03).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTimelineConfigurationSettings } from "../src/ui/config/timelineConfigurationSchema.js";

test("the new options have their defaults", () => {
  const { options } = normalizeTimelineConfigurationSettings({});
  assert.equal(options.timeline.showRectypeIcon, true);
  assert.equal(options.timeline.minYear, null);
  assert.equal(options.timeline.maxYear, null);
  assert.equal(options.timeline.limitToExtent, false);
  assert.equal(options.timeline.zoomInLimit, "");
  assert.equal(options.timeline.zoomOutLimit, "");
  assert.equal(options.timeline.maxAllowedFeatures, 1000);
  assert.equal(options.behaviour.zoomToExtent, true);
});

test("values are kept when valid, invalid ones fall back", () => {
  const { options } = normalizeTimelineConfigurationSettings({ options: {
    timeline: { showRectypeIcon: false, minYear: "-500", maxYear: 1.5, limitToExtent: true,
      zoomInLimit: "days", zoomOutLimit: "weeks", maxAllowedFeatures: "5000" },
    behaviour: { zoomToExtent: false },
  } });
  assert.equal(options.timeline.showRectypeIcon, false);
  assert.equal(options.timeline.minYear, -500);
  assert.equal(options.timeline.maxYear, null);
  assert.equal(options.timeline.limitToExtent, true);
  assert.equal(options.timeline.zoomInLimit, "days");
  assert.equal(options.timeline.zoomOutLimit, "");
  assert.equal(options.timeline.maxAllowedFeatures, 5000);
  assert.equal(options.behaviour.zoomToExtent, false);

  const odd = normalizeTimelineConfigurationSettings({ options: { timeline: { maxAllowedFeatures: 300 } } });
  assert.equal(odd.options.timeline.maxAllowedFeatures, 1000);
});
