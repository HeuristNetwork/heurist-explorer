/**
 * @file storyMapPatterns.js
 * @brief Place patterns and animation of a story map (plan 27q4 §4, §5): the line of one story element by its pattern
 *        (`map.connect`: path, arc, star, pairs, change or auto), arrow heads, a point along a line, and the animation
 *        steps of a preset (`map.animation`). Pure functions, no DOM: the model, the binding and the Map module use them.
 *
 *   const line = connectGeometry('arc', begin, transition, end);   // GeoJSON geometry or null
 *   const arrows = arrowHeads(line);                                // polygons at the line ends
 *   const steps = animationSteps({ preset: 'draw_path' });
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

/** How the places of one story element are connected (plan 27q4 §4). */
export const STORY_CONNECTS = Object.freeze(['none', 'auto', 'path', 'arc', 'star', 'pairs', 'change']);

/** Patterns whose lines get an arrow head at their end. */
export const ARROW_CONNECTS = Object.freeze(['path', 'arc', 'pairs']);

/** Actions of an animation step (plan 27q4 §5.1). */
export const ANIMATION_ACTIONS = Object.freeze(['fly', 'fade_in', 'fade_out', 'style', 'draw_line', 'follow_path', 'morph']);

/** Scopes of an animation step: the layers of the current element. */
export const ANIMATION_SCOPES = Object.freeze(['begin', 'transition', 'end', 'line', 'all']);

/** Actions that make their scope appear: the scope is hidden until its step runs. */
export const APPEARING_ACTIONS = Object.freeze(['fade_in', 'draw_line']);

/**
 * The animation presets (plan 27q4 §5.1, presets only, §8.2). `fly` without a duration uses `map.duration`.
 */
export const ANIMATION_PRESETS = Object.freeze({
  none: Object.freeze([{ action: 'fly', duration: 0 }]),
  fly: Object.freeze([{ action: 'fly' }]),
  fly_fade: Object.freeze([
    { action: 'fly' },
    { action: 'fade_in', scope: 'begin', duration: 600 },
    { action: 'fade_in', scope: 'transition', duration: 600 },
    { action: 'fade_in', scope: 'line', duration: 600 },
    { action: 'fade_in', scope: 'end', duration: 600 }
  ]),
  draw_path: Object.freeze([
    { action: 'fly' },
    { action: 'fade_in', scope: 'begin', duration: 400 },
    { action: 'fade_in', scope: 'transition', duration: 400 },
    { action: 'draw_line', scope: 'line', duration: 1500 },
    { action: 'fade_in', scope: 'end', duration: 400 }
  ]),
  follow_path: Object.freeze([
    { action: 'fly' },
    { action: 'fade_in', scope: 'begin', duration: 400 },
    { action: 'follow_path', scope: 'line', duration: 3000 },
    { action: 'fade_in', scope: 'end', duration: 400 }
  ]),
  morph: Object.freeze([
    { action: 'fly' },
    { action: 'morph', scope: 'begin', duration: 2000 }
  ])
});

/** Preset names in the order of the form. */
export const ANIMATION_PRESET_NAMES = Object.freeze(Object.keys(ANIMATION_PRESETS));

/** Points per curve segment of an arc. */
const ARC_POINTS = 24;

/** Bend of an arc: the control point lies this part of the segment length beside its middle. */
const ARC_BEND = 0.2;

/** Roles of the symbology of a story map (review 3 of 27q4, §11): the places by role, the moving symbol, the line. */
export const SYMBOLOGY_ROLES = Object.freeze(['begin', 'transition', 'end', 'mover', 'line']);

/** Roles of the places of an element, in their order on the line. */
const PLACE_ROLES = Object.freeze(['begin', 'transition', 'end']);

/** @returns {boolean} A plain object. */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A geographic field path as in Query sources (`MapFieldSelector.php`): `rty:dty` (own field) or
 * `rty:lt<ptr>:rty:…:dty` (a field of linked records).
 *
 * @param {*} value
 * @returns {boolean}
 */
export function isGeoPath(value) {
  return typeof value === 'string' && /^\d+(?::(?:lt|lf|rt|rf|r)\d*:\d+)*:\d+$/i.test(value.trim());
}

/** Geo field paths of a role (unique, trimmed). */
export function geoPaths(value) {
  return [...new Set((Array.isArray(value) ? value : []).filter(isGeoPath).map((item) => item.trim()))];
}

/**
 * The symbology of a story map by role (27q4 §11): `map.symbology.{begin, transition, end, mover, line}`; the older
 * `elementSymbology` gives begin, transition and end, the older `lineSymbology` the line. A missing role is null (the
 * default style of the map).
 *
 * @param {object} map `map` of the stored settings.
 * @returns {{begin: object|null, transition: object|null, end: object|null, mover: object|null, line: object|null}}
 */
export function normalizeSymbology(map) {
  const stored = isObject(map?.symbology) ? map.symbology : {};
  const older = { begin: map?.elementSymbology, transition: map?.elementSymbology, end: map?.elementSymbology, line: map?.lineSymbology };
  const result = {};
  for (const role of SYMBOLOGY_ROLES) {
    const value = isObject(stored[role]) ? stored[role] : (isObject(older[role]) ? older[role] : null);
    result[role] = value && Object.keys(value).length ? structuredClone(value) : null;
  }
  return result;
}

/**
 * The symbology of a role with all its thematic maps in force (27q4 §13, 2026-12-07): a role has no legend to choose
 * one, so the thematic maps are joined into one active map — their base symbols merged in order, their fields one
 * after another (the Map applies one range per field: e.g. the dash array by Movement type from the first map, the
 * colour by Nation from the second). *Active by default* is not needed. Without thematic maps: the symbology as it is.
 *
 * @param {object|null} symbology A role symbology (`{symbol, thematic}` or a plain symbol).
 * @returns {object|null}
 */
export function combinedThematicSymbology(symbology) {
  if (!isObject(symbology) || !symbology.thematic) return symbology;
  const maps = (Array.isArray(symbology.thematic) ? symbology.thematic : [symbology.thematic]).filter(isObject);
  if (!maps.length) return symbology;
  const symbol = Object.assign({}, ...maps.map((theme) => (isObject(theme.symbol) ? theme.symbol : {})));
  const fields = maps.flatMap((theme) => (Array.isArray(theme.fields) ? theme.fields : []));
  const title = maps.map((theme) => theme.title).filter(Boolean).join(' + ');
  return { ...symbology, thematic: [{ ...(title ? { title } : {}), active: true, symbol, fields }] };
}

/**
 * The pattern of stored settings: `map.connect`, else the older `map.places.connect` (true = auto, false = none).
 *
 * @param {object} map `map` of the stored settings.
 * @param {boolean} [olderConnect] The older boolean (read by the model).
 * @returns {string} One of STORY_CONNECTS.
 */
export function normalizeConnect(map, olderConnect = false) {
  const stored = map?.connect;
  if (STORY_CONNECTS.includes(stored)) return stored;
  if (stored === true) return 'auto';
  return olderConnect ? 'auto' : 'none';
}

/**
 * One animation step, or null when it can not be used.
 *
 * @param {object} step
 * @returns {object|null}
 */
function normalizeStep(step) {
  if (!isObject(step) || !ANIMATION_ACTIONS.includes(step.action)) return null;
  const result = { action: step.action };
  if (ANIMATION_SCOPES.includes(step.scope)) result.scope = step.scope;
  const duration = Number(step.duration);
  if (step.duration != null && Number.isFinite(duration) && duration >= 0) result.duration = Math.min(duration, 60000);
  if (step.action === 'style' && isObject(step.style)) result.style = structuredClone(step.style);
  return result;
}

/**
 * The stored animation: a preset (default `fly`, the flight of 27q1), or own steps with the preset `custom` (the
 * format allows them, the form offers presets only).
 *
 * @param {*} value `map.animation`.
 * @returns {{preset: string, steps?: Array<object>}}
 */
export function normalizeAnimation(value) {
  const stored = isObject(value) ? value : {};
  if (stored.preset === 'custom' && Array.isArray(stored.steps)) {
    const steps = stored.steps.map(normalizeStep).filter(Boolean);
    if (steps.length) return { preset: 'custom', steps };
  }
  return { preset: ANIMATION_PRESET_NAMES.includes(stored.preset) ? stored.preset : 'fly' };
}

/**
 * The steps of an animation: those of its preset, or its own steps.
 *
 * @param {{preset: string, steps?: Array<object>}} animation normalizeAnimation.
 * @returns {Array<object>} Copies of the steps.
 */
export function animationSteps(animation) {
  const steps = animation?.preset === 'custom' && Array.isArray(animation.steps)
    ? animation.steps : (ANIMATION_PRESETS[animation?.preset] || ANIMATION_PRESETS.fly);
  return steps.map((step) => ({ ...step }));
}

/**
 * The scopes that start hidden: their first step makes them appear (fade in, draw line), and the end polygons of a
 * morph (they appear when the begin polygon has become their shape).
 *
 * @param {Array<object>} steps animationSteps.
 * @returns {Set<string>} Scopes (`begin`, `transition`, `end`, `line`; `all` = every one).
 */
export function hiddenScopes(steps) {
  const seen = new Set();
  const hidden = new Set();
  for (const step of steps || []) {
    const scopes = !step.scope || step.scope === 'all' ? ['begin', 'transition', 'end', 'line'] : [step.scope];
    for (const scope of scopes) {
      if (step.action === 'fly' || seen.has(scope)) continue;
      seen.add(scope);
      if (APPEARING_ACTIONS.includes(step.action)) hidden.add(scope);
    }
    if (step.action === 'morph' && !seen.has('end')) {
      seen.add('end');
      hidden.add('end');
    }
  }
  return hidden;
}

/**
 * Points of a light curve from `a` to `b` (a quadratic Bézier, the control point beside the middle; plan 27q4 §8.5).
 *
 * @param {number[]} a [lng, lat]
 * @param {number[]} b [lng, lat]
 * @param {number} [count] Points of the curve.
 * @returns {Array<number[]>} From `a` to `b`.
 */
export function curvePoints(a, b, count = ARC_POINTS) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  if (!dx && !dy) return [a, b];
  // to the left of the direction of travel
  const control = [(a[0] + b[0]) / 2 - dy * ARC_BEND, (a[1] + b[1]) / 2 + dx * ARC_BEND];
  const points = [];
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    const u = 1 - t;
    points.push([u * u * a[0] + 2 * u * t * control[0] + t * t * b[0], u * u * a[1] + 2 * u * t * control[1] + t * t * b[1]]);
  }
  return points;
}

/**
 * The automatic pattern of 27q1: path, star or pairs by the numbers of places.
 *
 * @param {Array<number[]>} begin
 * @param {Array<number[]>} transition
 * @param {Array<number[]>} end
 * @returns {Array<Array<number[]>>} Lines.
 */
function autoLines(begin, transition, end) {
  if (begin.length > 1 || end.length > 1) {
    const lines = [];
    if (transition.length) {
      for (const point of begin) lines.push([point, transition[0]]);
      if (transition.length > 1) lines.push([...transition]);
      for (const point of end) lines.push([transition[transition.length - 1], point]);
    } else if (begin.length === 1) {
      for (const point of end) lines.push([begin[0], point]);
    } else if (end.length === 1) {
      for (const point of begin) lines.push([point, end[0]]);
    } else if (begin.length === end.length) {
      begin.forEach((point, index) => lines.push([point, end[index]]));
    }
    return lines;
  }
  const line = [...begin.slice(0, 1), ...transition, ...end.slice(0, 1)];
  return line.length > 1 ? [line] : [];
}

/**
 * A star: the single begin (or the single end, or the first place) is the centre, a spoke to every other place.
 *
 * @returns {Array<Array<number[]>>} Lines.
 */
function starLines(begin, transition, end) {
  const all = [...begin, ...transition, ...end];
  if (all.length < 2) return [];
  if (end.length === 1 && begin.length > 1) return [...begin, ...transition].map((point) => [point, end[0]]);
  const centre = begin[0] || transition[0] || end[0];
  return all.filter((point) => point !== centre).map((point) => [centre, point]);
}

/**
 * The lines of one story element by its pattern (plan 27q4 §4). A pattern draws within the element only (§8.1).
 *
 * @param {string} type One of STORY_CONNECTS.
 * @param {Array<number[]>} begin Begin points ([lng, lat]; a polygon gives its centre).
 * @param {Array<number[]>} transition Transition points, in order.
 * @param {Array<number[]>} end End points.
 * @param {{beginPolygons?: boolean, endPolygons?: boolean}} [options] `change` needs polygons at both ends; without
 *        them it falls back to `path`.
 * @returns {object|null} GeoJSON LineString / MultiLineString, or null without a line.
 */
export function connectGeometry(type, begin = [], transition = [], end = [], { beginPolygons = false, endPolygons = false } = {}) {
  let pattern = STORY_CONNECTS.includes(type) ? type : 'none';
  if (pattern === 'change') {
    if (beginPolygons && endPolygons) return null;
    pattern = 'path';
  }
  let lines = [];
  if (pattern === 'auto') lines = autoLines(begin, transition, end);
  else if (pattern === 'path' || pattern === 'arc') {
    const line = [...begin, ...transition, ...end];
    if (line.length > 1) lines = [line];
  } else if (pattern === 'star') lines = starLines(begin, transition, end);
  else if (pattern === 'pairs') {
    const count = Math.min(begin.length, end.length);
    for (let index = 0; index < count; index += 1) lines.push([begin[index], end[index]]);
  }
  if (pattern === 'arc') {
    lines = lines.map((line) => line.slice(1).reduce((points, point, index) => {
      const curve = curvePoints(line[index], point);
      return [...points, ...(index ? curve.slice(1) : curve)];
    }, []));
  }
  lines = lines.filter((line) => line.length > 1);
  if (!lines.length) return null;
  return lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines };
}

/**
 * The arrows at the end of each line (review 2026-11-30: an icon, not a drawn triangle): the end point and the
 * bearing of the last segment on the screen (Web Mercator), in degrees clockwise from north.
 *
 * @param {object|null} geometry LineString or MultiLineString.
 * @returns {Array<{coordinates: number[], bearing: number}>}
 */
export function arrowPoints(geometry) {
  const lines = geometry?.type === 'LineString' ? [geometry.coordinates] : (geometry?.type === 'MultiLineString' ? geometry.coordinates : []);
  const mercator = (lat) => (Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360)) * 180) / Math.PI;
  const arrows = [];
  for (const line of lines) {
    if (!Array.isArray(line) || line.length < 2) continue;
    const tip = line[line.length - 1];
    const from = line[line.length - 2];
    const dx = tip[0] - from[0];
    const dy = mercator(tip[1]) - mercator(from[1]);
    if (!dx && !dy) continue;
    const bearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
    arrows.push({ coordinates: [...tip], bearing: Math.round(bearing * 10) / 10 });
  }
  return arrows;
}

/** @returns {number} Length of a line in its own units (degrees). */
export function lineLength(line) {
  let length = 0;
  for (let index = 1; index < (line?.length || 0); index += 1) {
    length += Math.hypot(line[index][0] - line[index - 1][0], line[index][1] - line[index - 1][1]);
  }
  return length;
}

/**
 * The point at a part of the length of a line (follow_path, plan 27q4 §5.2).
 *
 * @param {Array<number[]>} line Points.
 * @param {number} t 0 = the first point, 1 = the last one.
 * @returns {number[]|null}
 */
export function pointAlong(line, t) {
  if (!Array.isArray(line) || !line.length) return null;
  if (line.length === 1) return line[0];
  const target = lineLength(line) * Math.min(1, Math.max(0, Number(t) || 0));
  let walked = 0;
  for (let index = 1; index < line.length; index += 1) {
    const [a, b] = [line[index - 1], line[index]];
    const step = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (walked + step >= target) {
      const part = step ? (target - walked) / step : 0;
      return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
    }
    walked += step;
  }
  return line[line.length - 1];
}

/** Concept code of the field of a story element that overrides the pattern and the animation (27q4 §10). */
export const ELEMENT_MAP_FIELD = '2-1090';

/**
 * The own map settings of one story element from its field *Animation and Styles* (2-1090; plan 27q4 §10, §11): they
 * replace those of the story map for this element. Accepted forms:
 * - JSON of the Animation and styles dialog: `{places: {begin, transition, end}, connect, animation, duration,
 *   symbology: {begin, transition, end, mover, line}}` (`animation` a preset name or `{preset, steps}`);
 * - the older text: lines or parts separated by `;` or `,`: `connect: arc` / `animation: draw_path` (also `=`).
 * Unknown names are ignored; the JSON of the legacy story map (a list of actions) gives nothing.
 *
 * @param {string|string[]|null} value The field value (the first one is read).
 * @returns {{places?: object, connect?: string, animation?: {preset: string, steps?: Array<object>}, duration?: number,
 *          symbology?: object}} Only what the element has.
 */
export function elementMapSettings(value) {
  const first = [value ?? ''].flat()[0];
  let stored = isObject(first) ? first : null;
  const text = stored ? '' : String(first ?? '').trim();
  if (!stored && !text) return {};
  if (!stored && text.startsWith('{')) {
    try {
      stored = JSON.parse(text);
    } catch {
      stored = null;
    }
  }
  if (!isObject(stored)) {
    if (text.startsWith('[')) return {};
    stored = {};
    for (const part of text.split(/[;,\n]/)) {
      const match = /^\s*(connect|animation)\s*[:=]\s*([a-z_]+)\s*$/i.exec(part);
      if (match) stored[match[1].toLowerCase()] = match[2].toLowerCase();
    }
  }
  const result = {};
  // own places: all three roles together replace those of the story map
  if (isObject(stored.places)) {
    const places = Object.fromEntries(PLACE_ROLES.map((role) => [role, geoPaths(stored.places[role])]));
    if (PLACE_ROLES.some((role) => places[role].length)) result.places = places;
  }
  if (STORY_CONNECTS.includes(stored.connect)) result.connect = stored.connect;
  const animation = isObject(stored.animation) ? stored.animation : { preset: stored.animation };
  if (ANIMATION_PRESET_NAMES.includes(animation.preset) || animation.preset === 'custom') {
    const normalized = normalizeAnimation(animation);
    if (normalized.preset === animation.preset) result.animation = normalized;
  }
  const duration = Number(stored.duration);
  if (stored.duration != null && stored.duration !== '' && Number.isFinite(duration) && duration >= 0) result.duration = Math.min(duration, 60000);
  if (isObject(stored.symbology)) {
    const symbology = {};
    for (const role of SYMBOLOGY_ROLES) {
      const own = stored.symbology[role];
      if (isObject(own) && Object.keys(own).length) symbology[role] = structuredClone(own);
    }
    if (Object.keys(symbology).length) result.symbology = symbology;
  }
  return result;
}

/**
 * The map settings for one element: its own values (elementMapSettings) over those of the story map — places as a
 * whole, the symbology per role.
 *
 * @param {object} map Normalised `map` of the story map.
 * @param {object} [own] `element.map`.
 * @returns {object} A `map` like the one of the story map.
 */
export function effectiveMap(map, own = null) {
  const base = map || {};
  const symbology = base.symbology || normalizeSymbology(base);
  if (!own || !Object.keys(own).length) return { ...base, symbology };
  const mine = own.symbology || {};
  return {
    ...base,
    places: own.places || base.places,
    connect: own.connect ?? base.connect,
    animation: own.animation ?? base.animation,
    duration: own.duration ?? base.duration,
    symbology: Object.fromEntries(SYMBOLOGY_ROLES.map((role) => [role, mine[role] ?? symbology[role] ?? null]))
  };
}
