/**
 * @file queryParameters.js
 * @brief Find and resolve named values in a Heurist query template.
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

import { extentToWkt } from '../utils/geoExtent.js';

const TOKEN = /\$([A-Za-z][A-Za-z0-9_]*)\$/g;
/** A value that is one token behind an optional operator, e.g. `=$X1$` or `-$X1$`. */
const WHOLE_TOKEN = /^([-=~@!<>]*)\$([A-Za-z][A-Za-z0-9_]*)\$$/;
/** Link keys whose value is a sub-query of other records. */
const NESTED_KEY = /^(?:lt|lf|rt|rf|related|links|connected)(?::|$)/;

/** Return parameter names in query order, without duplicates. */
export function queryParameterNames(query) {
  const names = new Set();
  visit(query, (value) => {
    if (typeof value !== 'string') return;
    for (const match of value.matchAll(TOKEN)) names.add(match[1]);
  });
  return [...names];
}

/** Return true when a query contains at least one named runtime value. */
export function hasQueryParameters(query) {
  return queryParameterNames(query).length > 0;
}

/**
 * Whether a query lost its parameters: its Filter Form has inputs, the query has no `$NAME$`. The Filter Builder never
 * gives this; it is the filled query of a Filter Form search, which must not replace the template.
 *
 * @param {Array|object|string} query Query.
 * @param {object|null} filterForm Filter form layout.
 * @returns {boolean}
 */
export function lostQueryParameters(query, filterForm) {
  const inputs = (filterForm?.groups || []).some((group) => (group.children || []).some((child) => child?.input));
  return inputs && !hasQueryParameters(query);
}

/** Infer transient input descriptions from the query and database definitions. */
export function describeQueryParameters(query, dbdefs) {
  const parameters = {};
  visit(query, (value, key, recordTypeId, nested, scopes, link) => {
    if (typeof value !== 'string') return;
    const names = [...value.matchAll(TOKEN)].map((match) => match[1]);
    if (!names.length) return;
    // r = relation type: the terms of the branch's relationship field (related:N, rt:N, rf:N),
    // or of the Relationship record's relation-type field (every relation type)
    const relationType = key === 'r';
    const fieldId = relationType
      ? (/^(?:rt|rf|related):([0-9]+)$/.exec(link || '')?.[1] || dbdefs?.dbconst?.('DT_RELATION_TYPE') || null)
      : /^(?:f|fc|geo):([0-9]+)/.exec(key)?.[1] || null;
    const field = fieldId ? dbdefs?.fieldGlobal?.(Number(fieldId)) : null;
    const fieldType = relationType ? 'relationtype' : field?.type || 'text';
    // fc:N = count of the field's values: always a whole number, never the field's own values
    const count = /^(?:fc|count|cnt):/.test(key);
    // f:N:code etc. = a text of the term (label, code, concept id, description), not its id
    const enumPart = /^f:\d+:(term|label|code|conceptid|concept|desc)$/.exec(key)?.[1] || null;
    const type = count ? 'number' : enumPart ? 'text'
      : key === 'geo' || key.startsWith('geo:') ? 'geo'
      : ['added', 'modified'].includes(key) ? 'date'
        : key === 'ids' || ['integer', 'float', 'year', 'numeric'].includes(fieldType) ? 'number'
          : ['enum', 'relationtype'].includes(fieldType) ? 'enum'
            : fieldType === 'date' ? 'date' : 'text';
    const recordType = recordTypeId ? dbdefs?.rectypeName?.(recordTypeId) : '';
    const fieldLabel = relationType ? 'Relation type'
      : (fieldId && structureFieldName(recordTypeId, fieldId, dbdefs)) || field?.name || key;
    const pathLabel = recordType ? `${recordType}.${fieldLabel}` : fieldLabel;
    for (const name of names) {
      parameters[name] ||= {
        type,
        integer: type === 'number' && (count || key === 'ids' || ['integer', 'year'].includes(fieldType)),
        // a count has no field values to list, facet or bound (countFieldId keeps the field)
        fieldId: fieldId && !count && !enumPart ? Number(fieldId) : null,
        enumPart,
        enumFieldId: enumPart && fieldId ? Number(fieldId) : null,
        count,
        countFieldId: count && fieldId ? Number(fieldId) : null,
        // predicate name (f, owner, addedby, ...) and scope, for value lists / facets
        predicate: String(key).split(':')[0],
        recordTypeId: recordTypeId ?? null,
        nested: Boolean(nested),
        // operator before a whole-value token (`''` = contains / falls in); null inside ranges
        operator: WHOLE_TOKEN.exec(value)?.[1] ?? null,
        // "starts with": `$X1$%`
        startsWith: /^\$[A-Za-z][A-Za-z0-9_]*\$%$/.test(value),
        geoMode: /^geo(?::\d+)?:(within|intersects)$/.exec(key)?.[1] || null,
        label: fieldLabel,
        pathLabel,
        // record types from the top level down to the field's own, e.g. ['Event', 'Person']
        hierarchy: scopes.map((scope) => rectypeNames(scope, dbdefs))
      };
    }
    if (/<>|></.test(value)) {
      const prefixRange = value.startsWith('<>') || value.startsWith('><');
      const parts = prefixRange ? value.slice(2).split('/', 2) : value.split('<>', 2);
      const first = /^\$([A-Za-z][A-Za-z0-9_]*)\$$/.exec(parts[0] || '');
      const second = /^\$([A-Za-z][A-Za-z0-9_]*)\$$/.exec(parts[1] || '');
      if (first && second) {
        parameters[first[1]].endInput = second[1];
        parameters[first[1]].range = true;
        // overlaps / between ('<>') or lies within ('><')
        parameters[first[1]].rangeOperator = value.includes('><') ? '><' : '<>';
      } else if (first || second) {
        const parameter = parameters[(first || second)[1]];
        parameter.range = true;
        parameter.endpoint = first ? 'from' : 'to';
        parameter.fixedValue = first ? { from: null, to: parts[1] }
          : { from: parts[0], to: null };
      }
    }
  });
  return parameters;
}

/** Comparison words of a parameter's operator token, by parameter type; '' = "is" (none shown). */
const OPERATOR_WORDS = {
  text: { '': 'contains', '=': '', '==': 'is exactly (case-sensitive)', '-': 'does not contain',
    '@+': 'contains all of the words', '@': 'contains any of the words', '@-': 'contains none of the words' },
  number: { '': '', '=': '', '-': 'is not', '>': 'is greater than', '>=': 'is at least', '<': 'is less than',
    '<=': 'is at most', '<>': 'is not' },
  date: { '': 'falls in', '=': 'is on', '>=': 'is on or after', '>': 'is after', '<=': 'is on or before', '<': 'is before' },
  enum: { '': '', '=': 'is exactly', '-': 'is not' }
};

/**
 * Comparison operator of a parameter in words (English, to localize), or '' for
 * "is" and for operators that can not be read from the template.
 *
 * @param {object} parameter Entry of {@link describeQueryParameters}.
 * @returns {string} E.g. "contains", "is before", "count of values is greater than".
 */
export function parameterOperatorLabel(parameter) {
  if (!parameter) return '';
  if (parameter.count) {
    const word = OPERATOR_WORDS.number[parameter.operator ?? ''] ?? '';
    return word ? `count of values ${word}` : 'count of values';
  }
  if (parameter.range && !parameter.endpoint) {
    if (parameter.type === 'date') return parameter.rangeOperator === '><' ? 'falls entirely within' : 'falls in or overlaps';
    return 'is between';
  }
  if (parameter.type === 'geo') return parameter.geoMode === 'intersects' ? 'intersects' : parameter.geoMode === 'within' ? 'is within' : '';
  if (parameter.type === 'text' && parameter.startsWith) return 'starts with';
  if (parameter.operator == null) return '';
  const words = OPERATOR_WORDS[parameter.type] || OPERATOR_WORDS.enum;
  return words[parameter.operator] ?? '';
}

/**
 * Names of text parameters picked from a value list (layout children with
 * `exact: true`): their values match exactly (V12).
 *
 * @param {object|null} filterForm Filter form layout.
 * @returns {Set<string>} Parameter names.
 */
export function exactParameterNames(filterForm) {
  const names = new Set();
  for (const group of filterForm?.groups || []) {
    for (const child of group.children || []) if (child?.exact === true && child.input) names.add(child.input);
  }
  return names;
}

/**
 * Names of date/number parameters picked from a list of ranges (layout
 * children with `groupBy` or `ranges` in a list mode): their values are
 * `"from/to"` strings (`aggregate op=ranges`).
 *
 * @param {object|null} filterForm Filter form layout.
 * @returns {Map<string, 'date'|'number'>} Parameter names and their kind (`groupBy`: date).
 */
export function rangeListParameterNames(filterForm) {
  const names = new Map();
  for (const group of filterForm?.groups || []) {
    for (const child of group.children || []) {
      if (child?.input && (child.groupBy || child.ranges) && ['select', 'radio', 'checkbox'].includes(child.mode)) {
        names.set(child.input, child.groupBy ? 'date' : 'number');
      }
    }
  }
  return names;
}

/**
 * Split a picked range `"from/to"` (a leading minus belongs to `from`).
 *
 * @param {string} value Range value.
 * @returns {[string, string]|null} Bounds, or null for a value without `/`.
 */
export function splitRangeValue(value) {
  const text = String(value ?? '');
  const cut = text.indexOf('/', 1);
  return cut > 0 ? [text.slice(0, cut), text.slice(cut + 1)] : null;
}

/** Put one predicate, or an OR group of several, into a resolved level. */
function addAlternatives(result, key, terms, joiner = 'any') {
  if (terms.length === 1) { result[key] = terms[0]; return; }
  const group = terms.map((term) => ({ [key]: term }));
  // a second OR group at the same level must not replace the first
  if (!result[joiner]) result[joiner] = group;
  else (result.all ||= []).push({ [joiner]: group });
}

/**
 * Replace runtime values and omit predicates whose values remain blank.
 *
 * @param {Array|object} query Query template with `$NAME$` tokens.
 * @param {object} [values] Values by parameter name.
 * @param {object|null} [filterForm] Layout; text parameters marked `exact`
 *        (picked from a list) become exact matches, several values an OR group;
 *        date/number ranges picked from a list fill the template's bounds
 *        (`<>$A$/$B$`, `$A$<>$B$`); a single value with any operator
 *        (`$A$`, `>$A$`, `=$A$`) is replaced by the range itself - dates
 *        `from/to` (falls in), numbers `from<>to` - and a negation is dropped.
 * @returns {{q: Array, extent: null}} Resolved query.
 */
export function resolveQueryParameters(query, values = {}, filterForm = null) {
  const exact = exactParameterNames(filterForm);
  const ranged = rangeListParameterNames(filterForm);
  const resolve = (node) => {
    if (Array.isArray(node)) return node.map(resolve).filter((item) => item !== null);
    if (!node || typeof node !== 'object') return node;
    const result = {};
    for (const [key, value] of Object.entries(node)) {
      const whole = typeof value === 'string' ? WHOLE_TOKEN.exec(value) : null;
      if (whole && exact.has(whole[2])) {
        // "<operator>$X$" picked from a list: exact value(s), OR between several
        const list = (Array.isArray(values[whole[2]]) ? values[whole[2]] : [values[whole[2]]])
          .filter((item) => item != null && item !== '');
        if (!list.length) continue;
        // a negated template ("-$X$", "!=$X$") excludes each value: != and AND
        const negate = whole[1].startsWith('-') || whole[1].startsWith('!');
        const terms = list.map((item) => `${negate ? '!=' : '='}${item}`);
        addAlternatives(result, key, terms, negate ? 'all' : 'any');
        continue;
      }
      if (Array.isArray(value) || (value && typeof value === 'object')) {
        const nested = resolve(value);
        if (nested === null || (Array.isArray(nested) && !nested.length)) continue;
        // a branch whose parameters were all left blank is dropped; a relation type picked
        // for an {"r":"$X$"} parameter is a condition and keeps it
        const pickedRelationType = Array.isArray(value) && value.some((item) => typeof item?.r === 'string'
          && WHOLE_TOKEN.test(item.r)) && nested.some((item) => Object.hasOwn(item, 'r'));
        if (/^(?:lt|lf|rt|rf|related)(?::|$)/.test(key)
          && Array.isArray(nested) && !pickedRelationType
          && nested.every((item) => Object.keys(item).every((name) => name === 't' || name === 'r'))) continue;
        result[key] = nested;
        continue;
      }
      if (typeof value !== 'string' || !TOKEN.test(value)) {
        TOKEN.lastIndex = 0;
        result[key] = value;
        continue;
      }
      TOKEN.lastIndex = 0;
      const names = [...value.matchAll(TOKEN)].map((match) => match[1]);
      // a list with several values and nothing picked gives [] - blank as well
      const present = (name) => [values[name]].flat().some((item) => item != null && item !== '');
      if ((key === 'geo' || key.startsWith('geo:'))
        && present(names[0]) && typeof values[names[0]] === 'object') {
        result[key] = extentToWkt(values[names[0]]);
        continue;
      }
      const bucketed = names.find((name) => ranged.has(name));
      if (bucketed) {
        // ranges picked from a list: each fills the template, several are alternatives
        const other = names.find((name) => name !== bucketed);
        const single = other ? null : WHOLE_TOKEN.exec(value);
        const range = ([from, to]) => (ranged.get(bucketed) === 'number' ? `${from}<>${to}` : `${from}/${to}`);
        const terms = (Array.isArray(values[bucketed]) ? values[bucketed] : [values[bucketed]])
          .map(splitRangeValue).filter(Boolean)
          .map((bounds) => (single ? range(bounds)
            : value.replace(TOKEN, (_, name) => (name !== bucketed ? bounds[1] : other ? bounds[0] : range(bounds)))));
        TOKEN.lastIndex = 0;
        if (terms.length) addAlternatives(result, key, terms);
        continue;
      }
      if (names.length === 2 && /<>|></.test(value)) {
        const [from, to] = names;
        if (!present(from) && !present(to)) continue;
        if (!present(from)) { result[key] = '<=' + values[to]; continue; }
        if (!present(to)) { result[key] = '>=' + values[from]; continue; }
      } else if (names.some((name) => !present(name))) continue;
      result[key] = value.replace(TOKEN, (_, name) => String(values[name]));
      TOKEN.lastIndex = 0;
    }
    return Object.keys(result).length ? result : null;
  };
  return { q: resolve(query) || [], extent: null };
}

/**
 * The query as with an empty Filter Form, for requests about all records of a source: a template sent to the server as it
 * is looks for the texts `$NAME$` and finds nothing.
 *
 * @param {Array|object|string|null} query Query, also as JSON text.
 * @returns {Array|object|string|null} Without the conditions with parameters; a query without parameters as given.
 */
export function queryWithoutParameters(query) {
  if (!hasQueryParameters(query)) return query;
  let value = query;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return query; }
  }
  return resolveQueryParameters(value, {}).q;
}

/** Marks the facet's own value while its path is located (never sent). */
const FACET_MARK = '\u0000facet\u0000';
/** Link keys a facet path can follow (`aggregate op=values&via=`). */
const LINK_STEP = /^(?:lt|lf|rt|rf|related)(?::|$)/;

/**
 * Facet request for a parameter inside linked branches: the main query without
 * the branch (`q`) and the branch path (`via`, outer first, each step keeping
 * its other filled conditions), so the server counts main records per value -
 * not the linked records (a Person with two "Visited" Events counts once).
 *
 * @param {Array} query Query template.
 * @param {object} values Values of the other parameters (this one left out).
 * @param {object|null} filterForm Layout.
 * @param {string} name The facet's parameter.
 * @returns {{q: Array, via: Array}|null} Request, or null when the parameter is not
 *          in a linked branch or sits in an any/all group (not expressible as a path).
 */
export function linkedFacetRequest(query, values, filterForm, name) {
  const resolved = resolveQueryParameters(query, { ...values, [name]: FACET_MARK }, filterForm).q;
  const holds = (value) => JSON.stringify(value ?? '').includes(JSON.stringify(FACET_MARK).slice(1, -1));
  const split = (level) => {
    for (let index = 0; index < level.length; index++) {
      const predicate = level[index];
      if (!predicate || typeof predicate !== 'object' || !holds(predicate)) continue;
      for (const [key, value] of Object.entries(predicate)) {
        if (!holds(value)) continue;
        const without = () => {
          const rest = { ...predicate };
          delete rest[key];
          return [...level.slice(0, index), ...(Object.keys(rest).length ? [rest] : []), ...level.slice(index + 1)];
        };
        if (typeof value === 'string') return { rest: without(), via: [] };
        if (LINK_STEP.test(key) && Array.isArray(value)) {
          const inner = split(value);
          return inner ? { rest: without(), via: [{ [key]: inner.rest }, ...inner.via] } : null;
        }
        return null;   // inside an any/all group or another structure
      }
    }
    return null;
  };
  const found = Array.isArray(resolved) ? split(resolved) : null;
  return found && found.via.length ? { q: found.rest, via: found.via } : null;
}

/** Visit scalar query values while retaining each predicate key. */
function visit(node, callback, key = '', recordTypeId = null, nested = false, scopes = [], link = null) {
  if (Array.isArray(node)) {
    const typePredicate = node.find((child) => child && typeof child === 'object'
      && !Array.isArray(child) && Object.hasOwn(child, 't'));
    const scope = typePredicate?.t ?? recordTypeId;
    const path = typePredicate ? [...scopes, typePredicate.t] : scopes;
    for (const child of node) visit(child, callback, key, scope, nested, path, link);
  } else if (node && typeof node === 'object') {
    for (const [name, value] of Object.entries(node)) {
      // the enclosing link key (e.g. related:109) travels down to its conditions
      const inner = NESTED_KEY.test(name) ? name : link;
      visit(value, callback, name, recordTypeId, nested || NESTED_KEY.test(name), scopes, inner);
    }
  } else callback(node, key, recordTypeId, nested, scopes, link);
}

/**
 * @returns {string} The field's name in the record structure (`rst_DisplayName`) of
 *          the first of the `t` value's record types that has it, or `''`.
 */
function structureFieldName(recordTypeId, fieldId, dbdefs) {
  if (recordTypeId == null || typeof dbdefs?.field !== 'function') return '';
  for (const id of String(recordTypeId).split(',').map((item) => item.trim()).filter(Boolean)) {
    const name = dbdefs.field(id, fieldId)?.name;
    if (name) return name;
  }
  return '';
}

/** @returns {string} Names of a `t` value's record types (`"10,12"` → `"Person / Place"`). */
function rectypeNames(value, dbdefs) {
  return String(value).split(',').map((id) => id.trim()).filter(Boolean)
    .map((id) => dbdefs?.rectypeName?.(id) || id).join(' / ');
}
