/**
 * @file timelineDates.js
 * @brief Text of the central date and of the visible range of the timeline, as exact as the current zoom:
 *        millennium, century, decade, year, month, day or day with time.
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
 * @returns {string} Text, e.g. `14th century`, `1350s`, `3 May 1969 14:05`.
 */
export function formatTimelineDate(date, unit, language = "eng") {
  const year = date.getFullYear();
  if (unit === "millennia") return periodText(year, 1000, language);
  if (unit === "centuries") return periodText(year, 100, language);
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
 * @returns {string} Text; empty when there is no range.
 */
export function timelineRangeText(range, mode = "center", language = "eng") {
  const start = new Date(range?.start ?? Number.NaN).getTime();
  const end = new Date(range?.end ?? Number.NaN).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "";

  const unit = timelineDateUnit(end - start);
  if (mode !== "range") return formatTimelineDate(new Date((start + end) / 2), unit, language);
  return `${formatTimelineDate(new Date(start), unit, language)} – ${formatTimelineDate(new Date(end), unit, language)}`;
}

/** A century or a millennium: `14th century`, `2nd millennium BCE`; `XIVe siècle`, `IIe millénaire av. J.-C.`. */
function periodText(year, size, language) {
  // the 14th century = 1301-1400; year 0 of the axis is before the 1st century
  const number = Math.max(1, Math.ceil(Math.abs(year) / size));
  const text = isFrench(language)
    ? `${roman(number)}${number === 1 ? "er" : "e"} ${size === 1000 ? "millénaire" : "siècle"}`
    : `${ordinal(number)} ${size === 1000 ? "millennium" : "century"}`;
  return year <= 0 ? `${text} ${temporalWords(language).bce}` : text;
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
