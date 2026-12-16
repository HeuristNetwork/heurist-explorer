/**
 * @file timelineDates.test.js
 * @brief Central date / current range text by zoom, its setting and the zoom out limit of 20 000 years (2026-12-16).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { formatTimelineDate, timelineDatePeriod, timelineDateUnit, timelineFilterRange, timelineRangeText } from "../src/ui/timelineDates.js";
import { TIMELINE_ZOOM_UNITS } from "../src/ui/config/timelineConfigurationDefaults.js";
import { HeuristTimelinePublicApi } from "../src/host/HeuristTimelinePublicApi.js";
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
  assert.equal(formatTimelineDate(local(1399), "centuries"), "14th century");
  assert.equal(formatTimelineDate(local(1400), "centuries"), "15th century");
  assert.equal(formatTimelineDate(local(1150), "centuries"), "12th century");
});

test("central date or both ends; empty without a range", () => {
  const range = { start: local(1900), end: local(1920) };
  assert.equal(timelineRangeText(range, "range"), "1900 – 1920");
  assert.match(timelineRangeText(range, "center"), /^19(09|10)$/);
  assert.equal(timelineRangeText(null), "");
});

test("the period of the central date, the filter of the maps", () => {
  const period = (date, unit) => Object.values(timelineDatePeriod(date, unit)).map((value) => value.toISOString().slice(0, -14));
  const date = local(1950, 2, 3, 14);
  assert.deepEqual(period(date, "millennia"), ["1000-01-01", "1999-12-31"]);
  assert.deepEqual(period(date, "centuries"), ["1900-01-01", "1999-12-31"]);
  assert.deepEqual(period(date, "decades"), ["1950-01-01", "1959-12-31"]);
  assert.deepEqual(period(date, "years"), ["1950-01-01", "1950-12-31"]);
  assert.deepEqual(period(date, "months"), ["1950-02-01", "1950-02-28"]);
  assert.deepEqual(period(date, "days"), ["1950-02-03", "1950-02-03"]);
  assert.deepEqual(period(date, "hours"), ["1950-02-03", "1950-02-03"]);
  assert.deepEqual(period(local(1950, 12, 31), "months"), ["1950-12-01", "1950-12-31"]);
  assert.deepEqual(period(local(-450), "centuries"), ["-000499-01-01", "-000400-12-31"]);
  assert.deepEqual(period(local(-450), "decades"), ["-000459-01-01", "-000450-12-31"]);
  assert.deepEqual(period(local(-50), "centuries"), ["-000099-01-01", "-000001-12-31"]);
  assert.deepEqual(period(local(50), "centuries"), ["0000-01-01", "0099-12-31"]);

  const range = { start: local(1340), end: local(1362) };
  assert.equal(timelineFilterRange(range, {}).start.toISOString().slice(0, 4), "1351");
  assert.deepEqual(timelineFilterRange(range, { dateMode: "range" }), range);
  assert.deepEqual(timelineFilterRange(range, { showToolbar: false }), range, "no toolbar: the visible range");
});

test("strict centuries and millennia", () => {
  const text = (year, unit = "centuries") => formatTimelineDate(local(year), unit, "eng", true);
  assert.deepEqual([1900, 1901, 2000, 2001].map((year) => text(year)), ["19th century", "20th century", "20th century", "21st century"]);
  assert.deepEqual([text(2000, "millennia"), text(2001, "millennia"), text(1350, "decades")], ["2nd millennium", "3rd millennium", "1350s"]);
  assert.deepEqual([text(-500), text(-400), text(50)], ["5th century BCE", "4th century BCE", "1st century"]);

  const period = (year, unit) => Object.values(timelineDatePeriod(local(year), unit, true)).map((value) => value.getUTCFullYear());
  assert.deepEqual(period(1900, "centuries"), [1801, 1900]);
  assert.deepEqual(period(1950, "centuries"), [1901, 2000]);
  assert.deepEqual(period(1950, "millennia"), [1001, 2000]);
  assert.deepEqual(period(1950, "decades"), [1950, 1959]);
  assert.deepEqual(period(-450, "centuries"), [-500, -401]);
  assert.deepEqual(period(-50, "centuries"), [-100, -1]);

  const { behaviour } = normalizeTimelineConfigurationSettings({}).options;
  assert.equal(behaviour.strictCentury, false);
  const sent = [];
  const application = { config: { settings: {}, ui: {}, behaviour }, engine: { setOptions() {} },
    dispatch() {}, notifyRange() { sent.push(this.config.behaviour.strictCentury); } };
  application.config.settings = normalizeTimelineConfigurationSettings({}).options.timeline;
  const api = new HeuristTimelinePublicApi(application);
  api.setConfiguration({ options: { behaviour: { strictCentury: true } } });
  assert.deepEqual(sent, [true], "the map filter follows the option at once");
  assert.equal(api.getConfiguration().options.behaviour.strictCentury, true);
});

test("a change of the mode sends the range again", () => {
  const sent = [];
  const application = { config: { settings: { dateMode: "center" }, ui: {} }, engine: { setOptions() {} },
    dispatch() {}, notifyRange() { sent.push(this.config.settings.dateMode); } };
  const api = new HeuristTimelinePublicApi(application);
  api.toggleDateMode();
  api.applyOptions({ labelMode: "hidden" });
  api.toggleDateMode();
  assert.deepEqual(sent, ["range", "center"]);
});

test("setting dateMode; a saved zoom out of 500 000 years becomes 20 000", () => {
  const timeline = (value) => normalizeTimelineConfigurationSettings({ options: { timeline: value } }).options.timeline;
  assert.equal(timeline({}).dateMode, "center");
  assert.equal(timeline({ dateMode: "range" }).dateMode, "range");
  assert.equal(timeline({ dateMode: "x" }).dateMode, "center");
  assert.equal(timeline({ zoomMax: 31536000000 * 500000 }).zoomMax, 31536000000 * 20000);
});
