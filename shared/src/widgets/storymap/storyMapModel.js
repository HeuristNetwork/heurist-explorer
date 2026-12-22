/**
 * @file storyMapModel.js
 * @brief Pure functions of the story map (plan 27q1 §4, §15): settings of a Presentation set of kind `storymap`, the
 *        query of the story of one topic, the order of the story elements, the default places of an element type and
 *        the GeoJSON of one element (places by role and the connection line). No DOM, no API: HStoryMap and the map
 *        bindings use them.
 *
 *   const settings = normalizeStoryMapSettings(JSON.parse(configuration));
 *   const query = storyQuery(settings, personId);            // → /records?q=…
 *   const elements = sortStoryElements(found, settings.story.order, { sourceId: personId });
 *   const features = elementFeatures(element, { connect: settings.map.connect });
 *
 * The server checks the same form in srv/Presentations/StoryMapSettings.php.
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

import { expansionLevelQuery, isTraversalKey, ruleDepth, ruleTargetTypes } from '../../data/expansionRules.js';
import {
  ARROW_CONNECTS, arrowPoints, connectGeometry, connectLines, connectValue, finalLines, geoPaths, isGeoPath, normalizeAnimation,
  normalizeConnect, normalizeSymbology
} from './storyMapPatterns.js';

/** Layouts of the story elements: Vertical, Horizontal, Carousel, Tabs (review 1, 2026-11-20). */
export const STORY_LAYOUTS = Object.freeze(['list', 'horizontal', 'carousel', 'tabs']);

/**
 * Places of other elements kept on the map (27q4 §15, 2026-12-08): none, the elements before the current one in their
 * own styles (a campaign, the route so far), or every element (grey).
 */
export const STORY_KEEPS = Object.freeze(['none', 'past', 'all']);

/** How the current element is distinguished (Vertical). */
export const STORY_DISTINCT = Object.freeze(['highlight', 'veil', 'none']);

/** Where the start info is shown (no own tab since review 3, 2026-11-20: a stored `tab` is `inline`). */
export const STORY_START_MODES = Object.freeze(['inline', 'header', 'none']);

/** Where the end info is shown. */
export const STORY_END_MODES = Object.freeze(['inline', 'footer', 'none']);

/** Orders of the story elements besides a field. */
export const STORY_ORDERS = Object.freeze(['date', 'rule', 'manual']);

/**
 * The story source of a single story (item 20, 2026-12-18): the elements come from a query, there is no topic record.
 * Not zero and not positive: never a record id.
 */
export const SINGLE_STORY_ID = -3;

/** The key of the manual order of a single story (`order.manual.single`); other stories: the topic id. */
export const SINGLE_ORDER_KEY = 'single';

/** Roles of the places of an element, in their order on the line. */
export const PATH_ROLES = Object.freeze(['begin', 'transition', 'end']);

/** Story elements read for one topic: default and most. */
export const STORY_LIMIT = Object.freeze({ default: 100, max: 1000 });

/**
 * Fields used as places of a new story by default (when the element type has them): concept codes per role. 2-28 is
 * the element's own geo field; the pointers lead to a Place and its location.
 */
export const DEFAULT_PLACE_CODES = Object.freeze({
  begin: Object.freeze(['2-28', '2-134', '1414-1092']),
  transition: Object.freeze(['1414-1090']),
  end: Object.freeze(['2-864'])
});

const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value);
const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);
const positiveId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};
const isField = (value) => positiveId(value) != null || (typeof value === 'string' && /^\d+-\d+$/.test(value));

// moved to storyMapPatterns.js (27q4 §11); kept as an export of the model
export { isGeoPath };

/** Texts by language (`{def, fre}`); anything else gives `{}`. */
function texts(value) {
  if (!isObject(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, text]) => typeof text === 'string'));
}

/** Geo field paths of a role. */
const paths = geoPaths;

/** The manual orders: topic id (a single story: `single`) → element ids. */
function manualOrders(value) {
  if (!isObject(value)) return {};
  const result = {};
  for (const [topic, ids] of Object.entries(value)) {
    const list = (Array.isArray(ids) ? ids : []).map(positiveId).filter(Boolean);
    const key = topic === SINGLE_ORDER_KEY ? topic : positiveId(topic);
    if (key && list.length) result[key] = list;
  }
  return result;
}

/**
 * The places of the stored settings; the older `patterns` (a path) give their geo paths. `connect`: the older boolean
 * (`map.places.connect`, a `path` pattern), read once by normalizeConnect (plan 27q4 §4).
 */
function places(map) {
  const own = isObject(map.places);
  const stored = own ? map.places : (Array.isArray(map.patterns) ? map.patterns.find((item) => item?.type === 'path') : null);
  const result = {};
  for (const role of PATH_ROLES) result[role] = paths(stored?.[role]);
  result.connect = own ? map.places.connect === true : Boolean(stored);
  return result;
}

/**
 * The settings of a story map with all defaults (plan 27q1 §15). Unknown values fall back to the default; older
 * settings (`patterns`, `overview`, `messages` at the top, `slideshow`) are converted. A single story (`story.single`)
 * has no topic type, rule, templates of the start / end info and introduction.
 *
 * @param {object|string|null} raw Stored configuration (2-1187), as JSON text or object.
 * @returns {object} Normalised settings.
 */
export function normalizeStoryMapSettings(raw) {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = value.trim() ? JSON.parse(value) : {};
    } catch {
      value = {};
    }
  }
  const settings = isObject(value) ? value : {};
  const story = isObject(settings.story) ? settings.story : {};
  const single = story.single === true;
  const rule = !single && isObject(story.rule) && story.rule.query != null && typeof story.rule.query === 'object' ? structuredClone(story.rule) : null;
  const order = isObject(story.order) ? story.order : {};
  const by = STORY_ORDERS.includes(order.by) ? order.by : (isField(order.by) ? (positiveId(order.by) ?? order.by) : 'date');
  const limit = Number(story.limit);
  const part = (key, modes, fallback) => {
    const stored = isObject(settings[key]) ? settings[key] : {};
    const mode = stored.mode === 'tab' ? 'inline' : stored.mode;
    return { mode: oneOf(mode, modes, fallback), template: single ? null : positiveId(stored.template), text: texts(stored.text) };
  };
  const presentation = isObject(settings.presentation) ? settings.presentation : {};
  const messages = isObject(presentation.messages) ? presentation.messages : (isObject(settings.messages) ? settings.messages : {});
  const layout = presentation.layout === 'slideshow' ? 'carousel' : presentation.layout;
  const map = isObject(settings.map) ? settings.map : {};
  const background = isObject(map.background) ? map.background : {};
  const duration = Number(map.duration);
  return {
    story: {
      // Single story (item 20, 2026-12-18): the elements are found by the query of the story map, there is no topic
      ...(single ? { single: true } : {}),
      // the record type of the story topics (27q3 Story map review, 2026-11-25): the range of Show for
      topicType: single ? null : positiveId(story.topicType),
      rule,
      order: { by, dir: order.dir === 'desc' ? 'desc' : 'asc', manual: manualOrders(order.manual) },
      limit: Number.isInteger(limit) && limit > 0 ? Math.min(limit, STORY_LIMIT.max) : STORY_LIMIT.default
    },
    element: { template: positiveId(settings.element?.template) },
    start: part('start', STORY_START_MODES, 'none'),
    end: part('end', STORY_END_MODES, 'none'),
    presentation: {
      layout: oneOf(layout, STORY_LAYOUTS, 'list'),
      distinct: oneOf(presentation.distinct, STORY_DISTINCT, 'highlight'),
      messages: { intro: single ? {} : texts(messages.intro), empty: texts(messages.empty) }
    },
    map: {
      // fromTopic (item 19b, 2026-12-18): the map document linked to the story topic, else mapDocument (may be null)
      background: positiveId(background.mapDocument) || (background.fromTopic === true && !single)
        ? {
          mapDocument: positiveId(background.mapDocument), timeFilter: background.timeFilter === true,
          ...(background.fromTopic === true && !single ? { fromTopic: true } : {})
        }
        : null,
      places: (({ connect, ...roles }) => roles)(places(map)),
      // the pattern of the places of an element and the animation (plan 27q4 §4, §5)
      connect: normalizeConnect(map, places(map).connect),
      animation: normalizeAnimation(map.animation),
      // by role: begin, transition, end, moving symbol, line (27q4 §11; the older element / line symbology read once)
      symbology: normalizeSymbology(map),
      duration: Number.isFinite(duration) && duration >= 0 ? duration : 1500,
      // places kept on the map: none, the elements before the current one (older `true`), all (27q4 §15)
      keep: map.keep === true ? 'past' : oneOf(map.keep, STORY_KEEPS, 'none')
    },
    actions: Array.isArray(settings.actions) ? structuredClone(settings.actions) : null
  };
}

/** Most records of a topic range (Show for in Explorer, Topics range of the website element) offered by a picker. */
export const RANGE_LIMIT = 500;

/**
 * A query restricted to one record type (a topic range, 27q3 §12-13): a JSON query gets `{t}` added, a text query `t:<type>`.
 *
 * @param {*} query
 * @param {number|null} type
 * @returns {*}
 */
export function withType(query, type) {
  if (!type || query == null || query === '') return query;
  if (typeof query === 'string') return `${query.trim()} t:${type}`;
  if (Array.isArray(query)) return [...query, { t: String(type) }];
  return [query, { t: String(type) }];
}

/**
 * The record types a query asks for at its top level: `t:10`, `{"t":"10"}` or `[{"t":"10,12"}]`.
 *
 * @param {*} query Text or JSON.
 * @returns {number[]} Record type ids, empty when the query does not give them.
 */
export function queryRecordTypes(query) {
  const list = (value) => String(value ?? '').split(',').map((item) => positiveId(item.trim())).filter(Boolean);
  let value = query;
  if (typeof value === 'string') {
    const text = value.trim();
    try {
      value = JSON.parse(text);
    } catch {
      const match = /(?:^|\s)t(?:ype)?:\s*"?(\d+(?:\s*,\s*\d+)*)/i.exec(text);
      return match ? list(match[1]) : [];
    }
  }
  for (const part of Array.isArray(value) ? value : [value]) {
    const types = isObject(part) ? list(part.t ?? part.type) : [];
    if (types.length) return types;
  }
  return [];
}

/**
 * The record type of the story topics: the stored one; for an older story map the first type of its query
 * (queryRecordTypes). A single story has none.
 *
 * @param {object} settings Normalised settings.
 * @param {*} [query] The story topics query (DT_QUERY_STRING), text or JSON.
 * @returns {number|null} Record type id.
 */
export function storyTopicType(settings, query = null) {
  if (settings?.story?.single) return null;
  return positiveId(settings?.story?.topicType) || queryRecordTypes(query)[0] || null;
}

/**
 * The record types of the story elements: the target types of the deepest level of the rule (its last branch).
 *
 * @param {object|null} rule Expansion rule.
 * @returns {number[]} Empty: any type (or no rule).
 */
export function storyElementTypes(rule) {
  let step = rule;
  while (step?.levels?.length) step = step.levels[step.levels.length - 1];
  return step ? ruleTargetTypes(step) : [];
}

/**
 * How a new story element is linked to its topic (Add story element, 2026-12-10): only a rule of one level with one
 * pointer field. `lt:F` — the element points to the topic (field F of the element); `lf:F` — the topic points to the
 * element (field F of the topic, e.g. Story element list). Several levels, relationships and links without a field
 * are too complex to fill in: the user adds the element and its link in the record editor.
 *
 * @param {object|null} rule Expansion rule of the story.
 * @returns {{types: number[], field: number, side: 'element'|'topic'}|{reason: 'none'|'complex'|'any-type'}}
 */
export function storyElementLink(rule) {
  if (!isObject(rule) || !rule.query) return { reason: 'none' };
  if (ruleDepth(rule) > 1) return { reason: 'complex' };
  const parts = (Array.isArray(rule.query) ? rule.query : [rule.query]).filter(isObject);
  const keys = parts.flatMap((part) => Object.keys(part)).filter(isTraversalKey);
  if (keys.length !== 1) return { reason: 'complex' };
  const match = /^(lt|lf):(\d+)$/.exec(keys[0]);
  if (!match) return { reason: 'complex' };
  const types = ruleTargetTypes(rule);
  if (!types.length) return { reason: 'any-type' };
  return { types, field: Number(match[2]), side: match[1] === 'lt' ? 'element' : 'topic' };
}

/**
 * The query of the story elements of one source record: the expansion rule from that record; a rule of several
 * levels gives the elements of its last level.
 *
 * @param {object} settings Normalised settings.
 * @param {number|string} sourceId The selected (or only) source record.
 * @returns {object|null} Query, or `null` without a rule or a record.
 */
export function storyQuery(settings, sourceId) {
  const rule = settings?.story?.rule;
  const id = positiveId(sourceId);
  if (!rule || !id) return null;
  return expansionLevelQuery(null, [rule], ruleDepth(rule), { parentIds: [id] });
}

/**
 * The source record whose story is shown: the last one of the selection; a source query with one result shows that
 * record without a selection (plan 27q1 §4).
 *
 * @param {Array<number|string>} selection Selected record ids, in the order they were selected.
 * @param {Array<number|string>} [sourceIds] Ids of the source query result.
 * @returns {number|null} Record id.
 */
export function storySourceId(selection, sourceIds = []) {
  const selected = (Array.isArray(selection) ? selection : []).map(positiveId).filter(Boolean);
  if (selected.length) return selected[selected.length - 1];
  const found = (Array.isArray(sourceIds) ? sourceIds : []).map(positiveId).filter(Boolean);
  return found.length === 1 ? found[0] : null;
}

/** Compares two values: numbers as numbers, everything else as text; empty values last. */
function compareValues(a, b) {
  const emptyA = a == null || a === '';
  const emptyB = b == null || b === '';
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : (emptyA ? 1 : -1);
  const numberA = Number(a);
  const numberB = Number(b);
  if (Number.isFinite(numberA) && Number.isFinite(numberB)) return numberA - numberB;
  return String(a).localeCompare(String(b));
}

/**
 * The story elements in the order of the settings.
 *
 * - `date`: `element.date` (a sortable value: the start of the first temporal field), then the title;
 * - a field: the first value of `element.fields[field]` (dates as temporalSortValue; `fieldId` resolves a concept code);
 * - `rule`: as found;
 * - `manual`: the ids stored for the topic (`order.manual[sourceId]`, a single story: `order.manual.single`), the other elements after them as found.
 * Empty values go last, also in `desc`.
 *
 * @param {Array<object>} elements `{id, title, date, fields: {fieldId: [values]}}`.
 * @param {{by: string|number, dir: string, manual?: object}} order Order of the settings.
 * @param {object} [options]
 * @param {(code: string|number) => number} [options.fieldId] Local id of a field code.
 * @param {number|null} [options.sourceId] The story topic (manual order).
 * @returns {Array<object>} New sorted array.
 */
export function sortStoryElements(elements, order = { by: 'date', dir: 'asc' }, { fieldId = (code) => positiveId(code), sourceId = null } = {}) {
  const list = Array.isArray(elements) ? [...elements] : [];
  if (order?.by === 'rule') return list;
  if (order?.by === 'manual') {
    const ids = order.manual?.[sourceId === SINGLE_STORY_ID ? SINGLE_ORDER_KEY : positiveId(sourceId)] || [];
    const position = new Map(ids.map((id, index) => [id, index]));
    return list
      .map((element, index) => ({ element, index, at: position.get(positiveId(element?.id)) ?? Infinity }))
      .sort((a, b) => (a.at === b.at ? a.index - b.index : (a.at < b.at ? -1 : 1)))
      .map((item) => item.element);
  }
  const field = order?.by === 'date' || order?.by == null ? null : fieldId(order.by);
  const key = (element) => {
    if (!field) return element?.date;
    const value = element?.fields?.[field]?.[0];
    return temporalSortValue(value) ?? value;
  };
  const direction = order?.dir === 'desc' ? -1 : 1;
  return list
    .map((element, index) => ({ element, index }))
    .sort((a, b) => {
      const keyA = key(a.element);
      const keyB = key(b.element);
      const emptyA = keyA == null || keyA === '';
      const emptyB = keyB == null || keyB === '';
      if (emptyA !== emptyB) return emptyA ? 1 : -1;
      return (direction * compareValues(keyA, keyB)) || compareValues(a.element?.title, b.element?.title) || (a.index - b.index);
    })
    .map((item) => item.element);
}

/**
 * The default places of a story element type (DEFAULT_PLACE_CODES): its own geo field as `rty:dty`, a pointer to a
 * Place as `rty:lt<ptr>:<place>:<geo>`.
 *
 * @param {number} rectypeId Type of the story elements.
 * @param {object} definitions
 * @param {(code: string) => ({id: number, type: string, targets: number[]}|null)} definitions.fieldOf The field of the
 *        concept code in the record type, or null.
 * @param {number} definitions.placeType Local id of Place (3-1009).
 * @param {number} definitions.geoField Local id of the location field (2-28).
 * @returns {{begin: string[], transition: string[], end: string[]}}
 */
export function defaultPlaces(rectypeId, { fieldOf, placeType, geoField }) {
  const result = { begin: [], transition: [], end: [] };
  const rty = positiveId(rectypeId);
  if (!rty || typeof fieldOf !== 'function') return result;
  for (const role of PATH_ROLES) {
    for (const code of DEFAULT_PLACE_CODES[role]) {
      const field = fieldOf(code);
      if (!field?.id) continue;
      if (field.type === 'geo') {
        result[role].push(`${rty}:${field.id}`);
      } else if (field.type === 'resource' && placeType && geoField && (field.targets || []).map(Number).includes(Number(placeType))) {
        result[role].push(`${rty}:lt${field.id}:${placeType}:${geoField}`);
      }
    }
  }
  return result;
}

/**
 * The place fields of a story element type that the story places editor can edit (plan 27q5 §5), by role: its own geo
 * field (`rty:dty`, kind `geo`) or one pointer to a place record with a geo field (`rty:lt<ptr>:<place type>:<geo>`,
 * kind `pointer`). Paths of other record types are left out; a deeper path or a relationship of this type makes the
 * role `complex` (edited in the record editor).
 *
 * @param {{begin?: string[], transition?: string[], end?: string[]}} places Geo field paths by role (effectiveMap).
 * @param {number} rectypeId Type of the story element.
 * @returns {Object<string, {fields: Array<{path: string, kind: 'geo'|'pointer', field: number, placeType: number|null,
 *          geoField: number|null}>, complex: boolean}>} Every role of PATH_ROLES.
 */
export function storyPlaceFields(places, rectypeId) {
  const rty = positiveId(rectypeId);
  const result = {};
  for (const role of PATH_ROLES) {
    const entry = { fields: [], complex: false };
    for (const path of paths(places?.[role])) {
      const parts = path.split(':');
      if (Number(parts[0]) !== rty) continue;
      const own = /^\d+:(\d+)$/.exec(path);
      const pointer = /^\d+:lt(\d+):(\d+):(\d+)$/i.exec(path);
      if (own) entry.fields.push({ path, kind: 'geo', field: Number(own[1]), placeType: null, geoField: null });
      else if (pointer) {
        entry.fields.push({ path, kind: 'pointer', field: Number(pointer[1]), placeType: Number(pointer[2]), geoField: Number(pointer[3]) });
      } else entry.complex = true;
    }
    result[role] = entry;
  }
  return result;
}

/**
 * Connection lines of a path (legacy `_createPointLinks`) as one geometry: `connectGeometry('path', …)` — one begin →
 * transitions → one end, forks of several begins or ends, pairs (storyMapPatterns.connectLines).
 *
 * @param {Array<number[]>} begin Coordinates of the begin points.
 * @param {Array<number[]>} transition Coordinates of the transition points, in order.
 * @param {Array<number[]>} end Coordinates of the end points.
 * @returns {object|null} GeoJSON geometry, or `null` when there is no line.
 */
export function pathGeometry(begin = [], transition = [], end = []) {
  return connectGeometry('path', begin, transition, end);
}

/**
 * The point a connection starts or ends at: a point; the centre of the bounds of a polygon (a polyline is a path of
 * its own, `pathOf`).
 */
function anchorOf(geometry) {
  if (geometry?.type === 'Point') return geometry.coordinates;
  if (geometry?.type === 'MultiPoint') return geometry.coordinates?.[0] ?? null;
  const bounds = featureBounds([{ geometry }]);
  return bounds ? [(bounds.west + bounds.east) / 2, (bounds.south + bounds.north) / 2] : null;
}

/**
 * The path of a polyline place (review 8 of 27q4, §16; a polyline place is followed along it, §30): its points in
 * their stored order, the parts of a multi-line one after another; null for other geometries.
 */
function pathOf(geometry) {
  const points = geometry?.type === 'LineString' ? geometry.coordinates
    : (geometry?.type === 'MultiLineString' ? (geometry.coordinates || []).flat() : null);
  return Array.isArray(points) && points.length > 1 ? points : null;
}

/**
 * GeoJSON features of one story element: its places by role (`begin`, `transition`, `end`; `place` for the element's
 * own geometry when no place was found), its lines (`role: 'line'`, one LineString each with its `stage`: begin forks
 * 0, main path or pairs 1, end forks 2; plan 27q4 §4, §14) and arrows (`role: 'arrow'`, points with the `bearing` of
 * the last segment) at the final ends for path and arc. A line starts and ends at a point place or the centre of a
 * polygon; a polyline place of any role is part of the line, from its first to its last point (§16, §30), smooth for a
 * smooth path. Such a polyline is drawn only as the line, in the line symbology (§30: else the path is made of
 * patches in several styles); points and polygons keep the symbology of their role. Every feature has `rec_ID` =
 * `story_ID` = the element.
 *
 * The place records of the element (`placeRecords[role][index].path`: `{code, recordIDs}` of the geo field path,
 * StoryMapService) go into `properties._placePaths` of a place and of each line and arrow (the places on it), so
 * a thematic map through a place pointer gives each line the value of its own places (§30).
 *
 * @param {object} element `{id, places: {begin: [geometry], transition, end}, placeRecords?, geo: [geometry]}`.
 * @param {{connect?: string|boolean}} [options] One of STORY_CONNECTS (older values converted; `true` = path).
 * @returns {Array<object>} Features.
 */
export function elementFeatures(element, { connect = 'none' } = {}) {
  const storyId = positiveId(element?.id);
  // the title for the popup of the map (8c, 2026-12-03: it showed rec_ID, story_ID and role); formatting tags removed
  const title = String(element?.title ?? '').replace(/<[^>]*>/g, '').trim();
  const rectype = Number(element?.rectype) || null;
  const feature = (geometry, role, paths = []) => ({ type: 'Feature', geometry, properties: {
    rec_ID: storyId, ...(title ? { rec_Title: title } : {}), ...(rectype ? { rec_RecTypeID: rectype } : {}), story_ID: storyId, role,
    ...(paths.length ? { _placePaths: paths } : {}) } });
  const pathOfPlace = (role, index) => {
    const path = element?.placeRecords?.[role]?.[index]?.path;
    return path?.code && Array.isArray(path.recordIDs) ? [path] : [];
  };
  const places = [];
  const nodes = {};
  for (const role of PATH_ROLES) {
    nodes[role] = [];
    (element?.places?.[role] || []).forEach((geometry, index) => {
      if (!geometry) return;
      const path = pathOf(geometry);
      const node = path || anchorOf(geometry);
      const item = { role, path, paths: pathOfPlace(role, index), feature: feature(geometry, role, pathOfPlace(role, index)) };
      places.push(item);
      if (node) nodes[role].push({ node, item });
    });
  }
  const features = [];
  if (!places.length) {
    for (const geometry of element?.geo || []) if (geometry) features.push(feature(geometry, 'place'));
  }
  const type = connectValue(connect) ?? 'none';
  // one feature per line, so each is drawn on its own; `stage` orders the animation (review 6 §14)
  const lines = connectLines(type, ...PATH_ROLES.map((role) => nodes[role].map((entry) => entry.node)));
  const onLine = new Set();
  const lineFeatures = [];
  for (const line of lines) {
    const items = line.places.map(({ role, index, whole }) => ({ entry: nodes[role][index], whole })).filter(({ entry }) => entry);
    for (const { entry, whole } of items) if (whole && entry.item.path) onLine.add(entry.item);
    const item = feature({ type: 'LineString', coordinates: line.coordinates }, 'line', items.flatMap(({ entry }) => entry.item.paths));
    item.properties.stage = line.stage;
    lineFeatures.push({ item, coordinates: line.coordinates });
  }
  // the places first (a polyline on a line: only the line), then the lines
  for (const item of places) if (!onLine.has(item)) features.push(item.feature);
  for (const { item } of lineFeatures) features.push(item);
  // an arrow icon where a line ends and no other goes on, turned by the last segment (review 2026-11-30, §14)
  if (ARROW_CONNECTS.includes(type)) {
    const final = new Set(finalLines(lines));
    lines.forEach((line, index) => {
      if (!final.has(line)) return;
      for (const arrow of arrowPoints({ type: 'LineString', coordinates: line.coordinates })) {
        const item = feature({ type: 'Point', coordinates: arrow.coordinates }, 'arrow', lineFeatures[index].item.properties._placePaths || []);
        item.properties.bearing = arrow.bearing;
        features.push(item);
      }
    });
  }
  return features;
}

/**
 * A text of the settings in a language (`def` as fallback), with `{title}` replaced by the title of the source record.
 *
 * @param {object} byLanguage `{def, fre, …}`.
 * @param {string} [language] Language code.
 * @param {string} [title] Title of the source record.
 * @returns {string} Text (may be empty).
 */
export function storyText(byLanguage, language = 'def', title = '') {
  const text = byLanguage?.[language] ?? byLanguage?.def ?? '';
  return String(text).replaceAll('{title}', title ?? '');
}

/**
 * A sortable number of a date value: a temporal object (JSON) gives its `estMinDate` (or its first date), a plain date `YYYY-MM-DD` gives
 * YYYY.MMDD (the same form), a year gives the year.
 *
 * @param {string|number|object|null} value Stored value of a date field.
 * @returns {number|null}
 */
export function temporalSortValue(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  let parsed = value;
  if (typeof value === 'string' && value.trim().startsWith('{')) {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (parsed && typeof parsed === 'object') {
    const limit = temporalLimit(parsed, false);
    return limit != null && typeof limit === 'object' ? null : temporalSortValue(limit);
  }
  const match = /^\s*(-?\d{1,6})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/.exec(String(parsed));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2] || 0);
  const day = Number(match[3] || 0);
  return year + (year < 0 ? -1 : 1) * (month * 100 + day) / 10000;
}

/**
 * The time of a whole story: the first start … the last end of the times of its elements (the Start / End cards filter
 * the background map by it, plan 41 §13.3, 2026-12-07). Elements without a time are left out.
 *
 * @param {Array<{time?: {start: string, end: string}|null}>} elements Story elements.
 * @returns {{start: string, end: string}|null} Null when no element has a time.
 */
export function storyTimeSpan(elements) {
  let span = null;
  for (const element of elements || []) {
    const time = element?.time;
    if (!time?.start) continue;
    const end = time.end || time.start;
    span = span
      ? {
          start: temporalSortValue(time.start) < temporalSortValue(span.start) ? time.start : span.start,
          end: temporalSortValue(end) > temporalSortValue(span.end) ? end : span.end
        }
      : { start: time.start, end };
  }
  return span;
}

/**
 * The time span of a date value as ISO-like dates (plan 41 §4: the time filter of the background map). A temporal
 * object gives `estMinDate` … `estMaxDate`; a plain date its day, month (whole month) or year (whole year).
 *
 * @param {string|number|object|null} value Stored value of a date field.
 * @returns {{start: string, end: string}|null}
 */
export function temporalSpan(value) {
  if (value == null || value === '') return null;
  let parsed = value;
  if (typeof value === 'string' && value.trim().startsWith('{')) {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (parsed && typeof parsed === 'object') {
    const [first, last] = [temporalLimit(parsed, false), temporalLimit(parsed, true)]
      .map((limit) => (limit != null && typeof limit === 'object' ? null : temporalSpan(limit)));
    return first ? { start: first.start, end: (last || first).end } : null;
  }
  if (typeof parsed === 'number') {
    const start = sortValueDate(parsed, false);
    return start ? { start, end: sortValueDate(parsed, true) } : null;
  }
  const match = /^\s*(-?\d{1,6})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/.exec(String(parsed));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2] || 0);
  const day = Number(match[3] || 0);
  return {
    start: isoDate(year, month || 1, day || 1),
    end: isoDate(year, month || 12, day || lastDay(year, month || 12))
  };
}

/**
 * The first (or last) date of a temporal object: its estimate as a number YYYY.MMDD, or the date text itself when the
 * object was stored without `estMinDate` / `estMaxDate` (CSV import before 2026-12-16).
 *
 * @param {object} date Temporal object.
 * @param {boolean} last The last date.
 * @returns {number|string|null}
 */
function temporalLimit(date, last) {
  const estimate = last ? (date.estMaxDate ?? date.estMinDate) : date.estMinDate;
  if (estimate != null && estimate !== '' && Number.isFinite(Number(estimate))) return Number(estimate);
  if (date.timestamp?.in) return date.timestamp.in;
  const { start, end } = date;
  const from = [start?.earliest, start?.in, start?.latest];
  const to = [end?.latest, end?.in, end?.earliest];
  return (last ? [...to, ...from.reverse()] : [...from, ...to.reverse()]).find(Boolean) ?? null;
}

/** A sortable number YYYY.MMDD as an ISO-like date; without month / day the first (or last, `end`) day of the year. */
function sortValueDate(value, end) {
  if (!Number.isFinite(value)) return null;
  const year = Math.trunc(value);
  const rest = Math.round(Math.abs(value - year) * 10000);
  const month = Math.floor(rest / 100);
  const day = rest % 100;
  if (!month) return end ? isoDate(year, 12, 31) : isoDate(year, 1, 1);
  return isoDate(year, month, day || (end ? lastDay(year, month) : 1));
}

/** The last day of a month. */
function lastDay(year, month) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, 0);
  return date.getUTCDate();
}

/** `YYYY-MM-DD` (a negative year keeps its sign). */
function isoDate(year, month, day) {
  const pad = (number, size) => String(Math.abs(number)).padStart(size, '0');
  return `${year < 0 ? '-' : ''}${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/**
 * Bounds of GeoJSON features.
 *
 * @param {Array<object>} features
 * @returns {{west: number, south: number, east: number, north: number}|null} Null without coordinates.
 */
export function featureBounds(features) {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const visit = (coordinates) => {
    if (!Array.isArray(coordinates)) return;
    if (typeof coordinates[0] === 'number' && typeof coordinates[1] === 'number') {
      west = Math.min(west, coordinates[0]);
      east = Math.max(east, coordinates[0]);
      south = Math.min(south, coordinates[1]);
      north = Math.max(north, coordinates[1]);
      return;
    }
    for (const item of coordinates) visit(item);
  };
  for (const feature of features || []) {
    const geometry = feature?.geometry;
    if (geometry?.type === 'GeometryCollection') for (const part of geometry.geometries || []) visit(part.coordinates);
    else visit(geometry?.coordinates);
  }
  return Number.isFinite(west) ? { west, south, east, north } : null;
}
