/**
 * @file timeSpan.js
 * @brief Time spans of records for the map filter by the timeline range (plan 41 §4): the ISO-like Heurist dates of
 *        `/time` and of `properties.when` of `/map` features (`[[start, end], ...]`) parsed to milliseconds, and the
 *        overlap of a record's spans with a range. No DOM: used by the Map, the Timeline and the story map.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

/**
 * An ISO-like Heurist date (`-0500`, `1347`, `1630-05`, `2016-11-17`, a Date) as a UTC Date; null when not a date.
 *
 * @param {*} value
 * @returns {Date|null}
 */
export function parseTemporalDate(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  if (!text) return null;
  const match = text.match(/^([+-]?\d{1,6})(?:-(\d{2})(?:-(\d{2}))?)?/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Math.max(1, Math.min(12, Number(match[2] || 1)));
  const day = Math.max(1, Math.min(31, Number(match[3] || 1)));
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * A time range `{start, end}` (Dates, ISO strings or milliseconds) as milliseconds; null when it is not a range.
 *
 * @param {{start: *, end: *}|null} range
 * @returns {{start: number, end: number}|null}
 */
export function normalizeTimeRange(range) {
  if (!range || typeof range !== 'object') return null;
  const ms = (value) => (typeof value === 'number' ? value : parseTemporalDate(value)?.getTime() ?? Number.NaN);
  const start = ms(range.start);
  const end = ms(range.end ?? range.start);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return start <= end ? { start, end } : { start: end, end: start };
}

/**
 * The last day of a date: a year (`1350`) ends on 31 December, a month (`1350-05`) on its last day.
 *
 * @param {*} value
 * @returns {Date|null}
 */
function spanEnd(value) {
  const date = parseTemporalDate(value);
  const partial = /^\s*[+-]?\d{1,6}(-\d{2})?\s*$/.exec(value instanceof Date ? '' : String(value ?? ''));
  if (!date || !partial) return date;
  const end = new Date(date);
  if (partial[1]) end.setUTCMonth(end.getUTCMonth() + 1, 0);
  else end.setUTCMonth(12, 0);
  return end;
}

/**
 * Whether a record with these spans is shown for the range: no range, or no usable span (features without a date are
 * always shown, plan 41 §4.1), or one span overlaps the range.
 *
 * @param {Array<Array<string>>|null} when `[[start, end], ...]`.
 * @param {{start: number, end: number}|null} range normalizeTimeRange.
 * @returns {boolean}
 */
export function timeSpansVisible(when, range) {
  if (!range || !Array.isArray(when) || !when.length) return true;
  let dated = false;
  for (const span of when) {
    const start = parseTemporalDate(Array.isArray(span) ? span[0] : span)?.getTime();
    if (!Number.isFinite(start)) continue;
    const end = spanEnd(Array.isArray(span) ? (span[1] ?? span[0]) : span)?.getTime() ?? start;
    dated = true;
    if (start <= range.end && end >= range.start) return true;
  }
  return !dated;
}
