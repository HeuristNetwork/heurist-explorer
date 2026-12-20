/**
 * @file querySourceKinds.js
 * @brief Kinds of Query Sources for the kind filter of their lists (plans 21a, 21b): parameterized, with expansion rules, geo, time.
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

import { hasQueryParameters } from './queryParameters.js';

/** Kinds: id, label, and the flag of a list item. */
export const QUERY_SOURCE_KINDS = Object.freeze([
  { id: 'parametrized', label: 'Parameterized', flag: 'parametrized' },
  { id: 'rules', label: 'Expansion rules', flag: 'hasRules' },
  { id: 'geo', label: 'Geo enabled', flag: 'hasGeo' },
  { id: 'time', label: 'Time enabled', flag: 'hasTime' }
]);

/**
 * Local ids of the fields the kinds are read from (0: unknown).
 *
 * @param {object|null} dbdefs HDbDefs.
 * @returns {{query: number, rules: number, geo: number, time: number}}
 */
export function querySourceKindFields(dbdefs) {
  return {
    query: Number(dbdefs?.localId?.('dty', '2-12')) || 0,
    rules: Number(dbdefs?.localId?.('dty', '2-1163')) || 0,
    geo: Number(dbdefs?.dbconst?.('DT_GEO_FIELDS')) || 0,
    time: Number(dbdefs?.dbconst?.('DT_TIMELINE_FIELDS')) || 0
  };
}

/**
 * The flags of a Query Source from its `/records` row.
 *
 * @param {object} row
 * @param {{query?: number, rules?: number, geo?: number, time?: number}} fields querySourceKindFields.
 * @returns {{parametrized: boolean, hasRules: boolean, hasGeo: boolean, hasTime: boolean}}
 */
export function querySourceKindFlags(row, fields = {}) {
  const query = firstText(row, fields.query);
  const rules = firstText(row, fields.rules).trim();
  return {
    parametrized: query ? hasQueryParameters(parseJson(query)) : false,
    hasRules: !['', '[]', 'null', '{}'].includes(rules),
    hasGeo: firstText(row, fields.geo) !== '',
    hasTime: firstText(row, fields.time) !== ''
  };
}

/**
 * Whether an item has every one of the kinds.
 *
 * @param {object} item Item with the flags.
 * @param {string[]} kinds Ids of kinds; none = any item.
 * @returns {boolean}
 */
export function hasQuerySourceKinds(item, kinds) {
  return QUERY_SOURCE_KINDS.every(({ id, flag }) => !(kinds || []).includes(id) || item?.[flag] === true);
}

/** @private First value of a field of a `/records` row, or ''. */
function firstText(row, field) {
  if (!field) return '';
  const values = row?.details?.[field] ?? row?.details?.[String(field)];
  const value = Array.isArray(values) ? values[0] : values;
  return value == null ? '' : String(typeof value === 'object' ? value.value ?? '' : value);
}

/** @private Parsed JSON, or the text itself. */
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
