/**
 * @file defaultSourceFields.js
 * @brief Default geographic and time fields of a Query Source (plan 43): paths from a record type to the geo or date
 *        fields of its own and of linked records, from the definitions in memory.
 *
 * The configuration of Explorer (section Query Sources) has only record types, in one list for geographic and one for
 * time fields. Links are followed to a selected type, and from it to another selected type of the same list
 * (Person > Life event > Place); never through other types.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { fieldPathCode } from './fieldPathCodes.js';

/** Field types of each kind of fields. */
export const SOURCE_FIELD_TYPES = Object.freeze({
  geo: Object.freeze(['geo']),
  time: Object.freeze(['date', 'year'])
});

/** Links followed from the record type of the query at most. */
export const MAX_LINK_LEVELS = 2;

/** Record types offered when linked records are switched on the first time: Place and Life event. */
const INITIAL_TYPES = Object.freeze({ geo: ['3-1009', '9-24'], time: ['9-24'] });

/** Default values of the configuration: own fields only. They are always used; linked fields are added (2026-12-21). */
export function defaultSourceSettings() {
  return { geo: { linked: false, types: [] }, time: { linked: false, types: [] } };
}

/**
 * Settings from the saved configuration, missing or wrong values replaced by the defaults.
 *
 * @param {*} value Saved value.
 * @returns {{geo: {linked: boolean, types: number[]}, time: {linked: boolean, types: number[]}}}
 */
export function normalizeSourceSettings(value) {
  const result = defaultSourceSettings();
  if (!value || typeof value !== 'object') return result;
  for (const kind of ['geo', 'time']) {
    const types = Array.isArray(value[kind]?.types) ? value[kind].types : [];
    result[kind] = {
      linked: value[kind]?.linked === true,
      types: [...new Set(types.map(Number).filter((id) => Number.isInteger(id) && id > 0))]
    };
  }
  return result;
}

/**
 * Record types set when linked records are switched on and no types are selected yet.
 *
 * @param {object|null} dbdefs HDbDefs.
 * @param {'geo'|'time'} kind Kind of fields.
 * @returns {number[]} Local ids; types the database does not have are left out.
 */
export function initialLinkedTypes(dbdefs, kind) {
  return (INITIAL_TYPES[kind] || []).map((code) => Number(dbdefs?.localId?.('rty', code)) || 0).filter((id) => id > 0);
}

/**
 * Codes of the geo or date fields that can be reached from a record type, own fields first, then by number of links.
 * Pointers without target types are not followed (they can point to anything), nor a type that is already in the path,
 * nor links from other records after a link to a record: those belong to other records as well.
 *
 * @param {object} dbdefs HDbDefs.
 * @param {number|string} rectypeId Record type of the query.
 * @param {object} options
 * @param {'geo'|'time'} options.kind Kind of fields.
 * @param {number[]|null} [options.types] Linked record types to use; null = all.
 * @param {number} [options.maxDepth] Links at most; 0 = own fields only.
 * @param {boolean} [options.incoming] Also records that point to the record (only with `types`).
 * @returns {string[]} Field codes (`10:28`, `10:lt134:12:28`).
 */
export function findFieldPaths(dbdefs, rectypeId, { kind, types = null, maxDepth = MAX_LINK_LEVELS, incoming = types !== null } = {}) {
  const root = Number(rectypeId);
  const wanted = SOURCE_FIELD_TYPES[kind];
  if (!(root > 0) || !wanted || !dbdefs?.fields) return [];
  const allowed = types === null ? null : types.map(Number);
  const codes = [];
  let level = [{ type: root, path: [], seen: [root] }];

  for (let depth = 0; level.length; depth += 1) {
    const next = [];

    for (const node of level) {
      const fields = dbdefs.fields(node.type) || [];
      for (const field of fields) {
        if (wanted.includes(field.type)) codes.push(fieldPathCode([...node.path, { dty: field.id }], root));
      }
      if (depth >= maxDepth) continue;
      // records that point to a linked record belong to others too (all events at the birth place of a person)
      const own = node.path.every((step) => step.via.link === 'lf');
      for (const { via, type } of linksOf(dbdefs, node.type, fields, incoming && own ? allowed : null)) {
        if (node.seen.includes(type) || (allowed && !allowed.includes(type))) continue;
        next.push({ type, path: [...node.path, { via }], seen: [...node.seen, type] });
      }
    }

    level = next;
  }

  return [...new Set(codes.filter(Boolean))];
}

/** Links of a record type: its pointers and relationship fields, then the pointers of `sources` to it. */
function linksOf(dbdefs, type, fields, sources) {
  const links = [];

  for (const field of fields) {
    if (field.type !== 'resource' && field.type !== 'relmarker') continue;
    const link = field.type === 'relmarker' ? 'r' : 'lt';
    for (const target of targetsOf(dbdefs, field.id)) {
      links.push({ via: { link, dty: field.id, targetRty: target }, type: target });
    }
  }

  for (const source of sources || []) {
    for (const field of dbdefs.fields(source) || []) {
      if (field.type === 'resource' && targetsOf(dbdefs, field.id).includes(Number(type))) {
        links.push({ via: { link: 'lf', dty: field.id, targetRty: Number(source) }, type: Number(source) });
      }
    }
  }

  return links;
}

/** Target record types of a pointer or relationship field; none when it is not constrained. */
function targetsOf(dbdefs, fieldId) {
  return (dbdefs.fieldGlobal?.(fieldId)?.targetTypes || []).map(Number);
}

/**
 * Default fields of a query. An empty list means "own fields", as everywhere: nothing is switched on, no linked field
 * was found, or the query has no single record type.
 *
 * @param {object|null} dbdefs HDbDefs.
 * @param {*} query Query of the source (text or JSON).
 * @param {object|null} settings Settings (`normalizeSourceSettings`).
 * @returns {{geo: string[], time: string[]}} Field codes.
 */
export function defaultSourceFields(dbdefs, query, settings) {
  const type = settings && dbdefs ? singleRecordType(query, dbdefs) : 0;
  return {
    geo: type ? defaultFieldsOf(dbdefs, type, 'geo', settings) : [],
    time: type ? defaultFieldsOf(dbdefs, type, 'time', settings) : []
  };
}

/**
 * Default fields of one kind for a record type (see `defaultSourceFields`).
 *
 * @param {object} dbdefs HDbDefs.
 * @param {number} rectypeId Record type.
 * @param {'geo'|'time'} kind Kind of fields.
 * @param {object} settings Settings.
 * @returns {string[]} Field codes.
 */
export function defaultFieldsOf(dbdefs, rectypeId, kind, settings) {
  const linked = settings?.[kind];
  if (!linked?.linked || !linked.types?.length) return [];
  const codes = findFieldPaths(dbdefs, rectypeId, { kind, types: linked.types });
  return codes.every(isOwnFieldCode) ? [] : codes;
}

/**
 * Whether a code is a field of the record itself, not of a linked record.
 *
 * @param {string} code Field code with its record type (`10:28`).
 * @returns {boolean}
 */
export function isOwnFieldCode(code) {
  return String(code).split(':').length === 2;
}

/**
 * The one record type of the records a query finds: its `t` predicate on the first level. Types of linked records
 * inside it do not count.
 *
 * @param {*} query Query text, JSON query or a wrapper with `q`.
 * @param {object|null} [dbdefs] HDbDefs, for concept codes (`t:3-1009`).
 * @returns {number} Record type id; 0 when there is none, or several.
 */
export function singleRecordType(query, dbdefs = null) {
  let value = query;
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^[[{]/.test(text)) {
      try { value = JSON.parse(text); } catch { return 0; }
    } else {
      const found = [...text.matchAll(/(?:^|\s)t(?:ype)?\s*:\s*(\S+)/gi)].map((match) => match[1]);
      return found.length === 1 ? recordTypeId(found[0], dbdefs) : 0;
    }
  }
  if (value && !Array.isArray(value) && typeof value === 'object' && value.q != null) return singleRecordType(value.q, dbdefs);
  const found = [value].flat().filter((item) => item && typeof item === 'object' && item.t != null).map((item) => item.t);
  return found.length === 1 ? recordTypeId(found[0], dbdefs) : 0;
}

/** One record type id from a `t` value (id or concept code); 0 for a list or a name. */
function recordTypeId(value, dbdefs) {
  const list = [value].flat();
  if (list.length !== 1) return 0;
  const text = String(list[0]).trim().replace(/^["']|["']$/g, '');
  if (/^\d+$/.test(text)) return Number(text);
  return /^\d+-\d+$/.test(text) ? Number(dbdefs?.localId?.('rty', text)) || 0 : 0;
}
