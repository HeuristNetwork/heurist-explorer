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

test("the years widen to records outside them; the extent limits without years; no limits without records", async () => {
  const { VisTimelineEngine } = await import("../src/engine/vis/VisTimelineEngine.js");
  const engine = (settings, items) => Object.assign(Object.create(VisTimelineEngine.prototype), {
    settings, items: { length: items.length, forEach: (fn) => items.forEach(fn) },
  });
  const year = (date) => date?.getUTCFullYear() ?? null;
  const magyars = [{ start: "0850-01-01" }, { start: "0894-01-01", end: "0955-06-01" }];
  // years 1200-2050, records 850-955: the records can be reached
  const wide = engine({ minYear: 1200, maxYear: 2050 }, magyars)._limitOptions();
  assert.deepEqual([year(wide.min), year(wide.max)], [844, 2051]);
  // records inside the years: the years stay
  const inside = engine({ minYear: 800, maxYear: 1000 }, magyars)._limitOptions();
  assert.deepEqual([year(inside.min), year(inside.max)], [800, 1001]);
  // only the extent
  const extent = engine({ limitToExtent: true }, magyars)._limitOptions();
  assert.deepEqual([year(extent.min), year(extent.max)], [844, 960]);
  // no years, no extent, no records
  assert.deepEqual([engine({}, magyars)._limitOptions().min, engine({ minYear: 1200 }, [])._limitOptions().max], [undefined, undefined]);
});
