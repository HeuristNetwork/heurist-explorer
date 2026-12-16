/**
 * @file timelineDates.test.js
 * @brief Central date / current range text by zoom, its setting and the zoom out limit of 20 000 years (2026-12-16).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { formatTimelineDate, timelineDateUnit, timelineRangeText } from "../src/ui/timelineDates.js";
import { TIMELINE_ZOOM_UNITS } from "../src/ui/config/timelineConfigurationDefaults.js";
import { normalizeTimelineConfigurationSettings } from "../src/ui/config/timelineConfigurationSchema.js";

/** Local date (the axis of vis-timeline is in local time). */
function local(year, month = 1, day = 1, hour = 0, minute = 0) {
  const date = new Date(2000, month - 1, day, hour, minute);
  date.setFullYear(year);
  return date;
}

test("the unit follows the visible range", () => {
  const { years, months, days } = TIMELINE_ZOOM_UNITS;
  assert.deepEqual([20000 * years, 1500 * years, 300 * years, 20 * years, 2 * years, 2 * months, 3 * days].map(timelineDateUnit),
    ["millennia", "centuries", "decades", "years", "months", "days", "hours"]);
});

test("dates in English and French", () => {
  const date = local(1350, 5, 3, 14, 5);
  const text = (language) => Object.keys(TIMELINE_ZOOM_UNITS).map((unit) => formatTimelineDate(date, unit, language));
  assert.deepEqual(text("eng"), ["2nd millennium", "14th century", "1350s", "1350", "May 1350", "3 May 1350", "3 May 1350 14:05"]);
  assert.deepEqual(text("fre"), ["IIe millénaire", "XIVe siècle", "années 1350", "1350", "mai 1350", "3 mai 1350", "3 mai 1350 14:05"]);
});

test("BCE and borders of centuries", () => {
  assert.equal(formatTimelineDate(local(-450), "centuries"), "5th century BCE");
  assert.equal(formatTimelineDate(local(-450), "decades"), "450s BCE");
  assert.equal(formatTimelineDate(local(-450), "years"), "450 BCE");
  assert.equal(formatTimelineDate(local(-450), "centuries", "fre"), "Ve siècle av. J.-C.");
  assert.equal(formatTimelineDate(local(50), "centuries", "fre"), "Ier siècle");
  assert.equal(formatTimelineDate(local(1400), "centuries"), "14th century");
  assert.equal(formatTimelineDate(local(1401), "centuries"), "15th century");
  assert.equal(formatTimelineDate(local(1150), "centuries"), "12th century");
});

test("central date or both ends; empty without a range", () => {
  const range = { start: local(1900), end: local(1920) };
  assert.equal(timelineRangeText(range, "range"), "1900 – 1920");
  assert.match(timelineRangeText(range, "center"), /^19(09|10)$/);
  assert.equal(timelineRangeText(null), "");
});

test("setting dateMode; a saved zoom out of 500 000 years becomes 20 000", () => {
  const timeline = (value) => normalizeTimelineConfigurationSettings({ options: { timeline: value } }).options.timeline;
  assert.equal(timeline({}).dateMode, "center");
  assert.equal(timeline({ dateMode: "range" }).dateMode, "range");
  assert.equal(timeline({ dateMode: "x" }).dateMode, "center");
  assert.equal(timeline({ zoomMax: 31536000000 * 500000 }).zoomMax, 31536000000 * 20000);
});
