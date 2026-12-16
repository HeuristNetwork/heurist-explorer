/**
 * @file timelineDates.js
 * @brief Text of the central date and of the visible range of the timeline, as exact as the current zoom:
 *        millennium, century, decade, year, month, day or day with time; and the period the maps are filtered by.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-timeline
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { dateToString } from "#shared/utils/temporal.js";
import { temporalWords } from "#shared/utils/temporalLocale.js";
import { TIMELINE_ZOOM_UNITS } from "./config/timelineConfigurationDefaults.js";

/** Units shown when the visible range has at least this many of them (as the zoom out limit: ten units). */
const UNITS_IN_RANGE = 10;

/**
 * The unit of the dates for a visible range: the largest one with ten units in the range, hours for less.
 *
 * @param {number} duration Visible range in milliseconds.
 * @returns {string} Key of TIMELINE_ZOOM_UNITS.
 */
export function timelineDateUnit(duration) {
  return Object.keys(TIMELINE_ZOOM_UNITS)
    .find((unit) => duration >= TIMELINE_ZOOM_UNITS[unit] * UNITS_IN_RANGE) || "hours";
}

/**
 * Text of a date with the precision of a unit. Local time, as the axis of vis-timeline.
 *
 * @param {Date} date Date.
 * @param {string} unit Key of TIMELINE_ZOOM_UNITS.
 * @param {string} [language] Language code (3 letters).
 * @param {boolean} [strict] Strict centuries and millennia, see periodNumber.
 * @returns {string} Text, e.g. `14th century`, `1350s`, `3 May 1969 14:05`.
 */
export function formatTimelineDate(date, unit, language = "eng", strict = false) {
  const year = date.getFullYear();
  if (unit === "millennia") return periodText(year, 1000, language, strict);
  if (unit === "centuries") return periodText(year, 100, language, strict);
  if (unit === "decades") return decadeText(year, language);

  let text = String(year);
  if (unit !== "years") text += `-${pad(date.getMonth() + 1)}`;
  if (unit === "days" || unit === "hours") text += `-${pad(date.getDate())}`;
  const result = dateToString(text, null, language) ?? text;
  return unit === "hours" ? `${result} ${pad(date.getHours())}:${pad(date.getMinutes())}` : result;
}

/**
 * Text of the visible range: its central date or both ends.
 *
 * @param {{start: Date|string, end: Date|string}|null} range Visible range.
 * @param {string} [mode] `center` or `range`.
 * @param {string} [language] Language code (3 letters).
 * @param {boolean} [strict] Strict centuries and millennia, see periodNumber.
 * @returns {string} Text; empty when there is no range.
 */
export function timelineRangeText(range, mode = "center", language = "eng", strict = false) {
  const start = new Date(range?.start ?? Number.NaN).getTime();
  const end = new Date(range?.end ?? Number.NaN).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "";

  const unit = timelineDateUnit(end - start);
  const text = (time) => formatTimelineDate(new Date(time), unit, language, strict);
  return mode === "range" ? `${text(start)} – ${text(end)}` : text((start + end) / 2);
}

/**
 * The whole period a date text names: 14th century = 1300-01-01 ... 1399-12-31 (strict: 1301 ... 1400), 1350s = 1350 ... 1359, 1350 = the
 * year. For hours it is the day: the dates of records have no time here. UTC, as the dates of records.
 *
 * @param {Date} date Date.
 * @param {string} unit Key of TIMELINE_ZOOM_UNITS.
 * @param {boolean} [strict] Strict centuries and millennia, see periodNumber.
 * @returns {{start: Date, end: Date}} First and last moment.
 */
export function timelineDatePeriod(date, unit, strict = false) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();
  const size = { millennia: 1000, centuries: 100, decades: 10 }[unit];
  if (size) {
    // decades are always 1350 ... 1359
    const shift = strict && unit !== "decades" ? 1 : 0;
    const first = (periodNumber(year, size, shift === 1) - 1) * size + shift;
    const last = first + size - 1;
    // BCE is counted back from the era: 450s BCE = -459 ... -450; year 0 belongs to the first period after it
    const [from, to] = year < 0 ? [-last, -(first || 1)] : [year === 0 ? 0 : first, last];
    return { start: utcDate(from, 0, 1), end: lastMoment(to + 1, 0, 1) };
  }
  if (unit === "years") return { start: utcDate(year, 0, 1), end: lastMoment(year + 1, 0, 1) };
  if (unit === "months") return { start: utcDate(year, month, 1), end: lastMoment(year, month + 1, 1) };
  return { start: utcDate(year, month, day), end: lastMoment(year, month, day + 1) };
}

/**
 * The range the maps are filtered by: the period of the central date when it is shown, else the visible range (also
 * without a toolbar: the visitor does not see the central date).
 *
 * @param {{start: Date|string, end: Date|string}} range Visible range.
 * @param {{dateMode?: string, showToolbar?: boolean}} [settings] Timeline settings.
 * @param {boolean} [strict] Strict centuries and millennia, see periodNumber.
 * @returns {{start: Date|string, end: Date|string}}
 */
export function timelineFilterRange(range, settings = {}, strict = false) {
  const start = new Date(range.start).getTime();
  const end = new Date(range.end).getTime();
  if (!isCentralDate(settings) || !Number.isFinite(start) || !Number.isFinite(end)) {
    return { start: range.start, end: range.end };
  }
  return timelineDatePeriod(new Date((start + end) / 2), timelineDateUnit(end - start), strict);
}

/**
 * Whether the timeline shows the central date (and its line).
 *
 * @param {{dateMode?: string, showToolbar?: boolean}} [settings] Timeline settings.
 * @returns {boolean}
 */
export function isCentralDate(settings = {}) {
  return settings.showToolbar !== false && settings.dateMode !== "range";
}

/** A UTC date; years 0-99 are not taken as 1900-1999. */
function utcDate(year, month, day) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

/** The last moment before a UTC date. */
function lastMoment(year, month, day) {
  return new Date(utcDate(year, month, day).getTime() - 1);
}

/**
 * Number of the period (century, millennium, decade) of a year, counted from the era in both directions.
 *
 * @param {number} year Year, negative = BCE.
 * @param {number} size Years in the period.
 * @param {boolean} strict There was no year 0: the 14th century = 1301-1400 and 1400-1301 BCE
 *        (`behaviour.strictCentury`); else by the first digits, 1300-1399.
 * @returns {number}
 */
function periodNumber(year, size, strict) {
  const value = Math.abs(year);
  return strict ? Math.max(1, Math.ceil(value / size)) : Math.floor(value / size) + 1;
}

/** A century or a millennium: `14th century`, `2nd millennium BCE`; `XIVe siècle`, `IIe millénaire av. J.-C.`. */
function periodText(year, size, language, strict) {
  const number = periodNumber(year, size, strict);
  const text = isFrench(language)
    ? `${roman(number)}${number === 1 ? "er" : "e"} ${size === 1000 ? "millénaire" : "siècle"}`
    : `${ordinal(number)} ${size === 1000 ? "millennium" : "century"}`;
  return year < 0 ? `${text} ${temporalWords(language).bce}` : text;
}

/** A decade: `1350s`, `350s BCE`; `années 1350`. */
function decadeText(year, language) {
  const decade = Math.floor(Math.abs(year) / 10) * 10;
  const text = isFrench(language) ? `années ${decade}` : `${decade}s`;
  return year < 0 ? `${text} ${temporalWords(language).bce}` : text;
}

/** Whether the language is French; the others are written in English, as temporalWords. */
function isFrench(language) {
  return /^fr/i.test(String(language ?? "").trim());
}

/** English ordinal: 1st, 2nd, 3rd, 11th. */
function ordinal(number) {
  const tens = number % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[number % 10] || "th";
  return `${number}${suffix}`;
}

/** Roman number. */
function roman(number) {
  const digits = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let rest = number;
  let result = "";

  for (const [value, digit] of digits) {
    while (rest >= value) {
      result += digit;
      rest -= value;
    }
  }

  return result;
}

/** Two-digit text of a number. */
function pad(value) {
  return String(value).padStart(2, "0");
}
