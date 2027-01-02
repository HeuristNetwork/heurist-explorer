/**
 * @file storyMapPatterns.js
 * @brief Place patterns and animation of a story map (plan 27q4 §4, §5, §14): the lines of one story element
 *        (`map.connect`: path, arc or smooth path, with or without arrows; forks and pairs by the numbers of places), arrows, a
 *        point along a line, and the animation steps of a preset (`map.animation`). Pure functions, no DOM: the model,
 *        the binding and the Map module use them.
 *
 *   const lines = connectLines('arc', begin, transition, end);     // [{coordinates, stage}]
 *   const arrows = arrowPoints(line);                              // end points and bearings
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

/**
 * How the places of one story element are connected (plan 27q4 §4, review 6 §14): straight lines, arcs or one
 * smooth curve through the places (§23), with or without arrows. Forks, stars and pairs follow from the numbers of begin, transition and end places (connectLines).
 */
export const STORY_CONNECTS = Object.freeze(['none', 'path', 'arc', 'smooth', 'path_noarrow', 'arc_noarrow', 'smooth_noarrow']);

/** Patterns whose lines get an arrow at their final ends. */
export const ARROW_CONNECTS = Object.freeze(['path', 'arc', 'smooth']);

/** Older values of `connect` (before review 6, 2026-12-08) and what they are read as. */
const OLDER_CONNECTS = Object.freeze({ auto: 'path', star: 'path', pairs: 'path', change: 'none' });

/**
 * One value of `connect`, older ones converted (`true` = path, `false` = none), unknown = null.
 *
 * @param {*} value
 * @returns {string|null} One of STORY_CONNECTS.
 */
export function connectValue(value) {
  if (value === true) return 'path';
  if (value === false) return 'none';
  if (STORY_CONNECTS.includes(value)) return value;
  return OLDER_CONNECTS[value] ?? null;
}

/** Actions of an animation step (plan 27q4 §5.1). */
export const ANIMATION_ACTIONS = Object.freeze(['fly', 'fade_in', 'fade_out', 'style', 'draw_line', 'follow_path', 'morph']);

/** Scopes of an animation step: the layers of the current element. */
export const ANIMATION_SCOPES = Object.freeze(['begin', 'transition', 'end', 'line', 'all']);

/** Actions that make their scope appear: the scope is hidden until its step runs. */
export const APPEARING_ACTIONS = Object.freeze(['fade_in', 'fade_in_out', 'draw_line']);

/**
 * The animation presets (plan 27q4 §5.1, presets only, §8.2). The steps without a duration (the flight, draw the path,
 * follow the path, morph, one place of fade in and out) take the animation duration `map.duration` each (§21); the short
 * fades are not longer than it. elementSteps adapts them to the places of an element.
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
  fade_in_out: Object.freeze([
    { action: 'fly' },
    { action: 'fade_in_out', scope: 'begin' },
    { action: 'fade_in_out', scope: 'transition', sequence: true },
    { action: 'fade_in', scope: 'end', duration: 600 }
  ]),
  draw_path: Object.freeze([
    { action: 'fly' },
    { action: 'fade_in', scope: 'begin', duration: 400 },
    { action: 'fade_in', scope: 'transition', duration: 400 },
    { action: 'draw_line', scope: 'line' },
    { action: 'fade_in', scope: 'end', duration: 400 }
  ]),
  follow_path: Object.freeze([
    { action: 'fly' },
    { action: 'fade_in', scope: 'begin', duration: 400 },
    { action: 'follow_path', scope: 'line' },
    { action: 'fade_in', scope: 'end', duration: 400 }
  ]),
  morph: Object.freeze([
    { action: 'fly' },
    { action: 'morph', scope: 'begin' }
  ])
});

/** Longest flight (ms) before a path or morph step: a long animation duration must not delay its start (§21). */
const FLIGHT_MAX = 1500;

/** Preset names in the order of the form. */
export const ANIMATION_PRESET_NAMES = Object.freeze(Object.keys(ANIMATION_PRESETS));

/** Points per curve segment of an arc. */
const ARC_POINTS = 24;

/** Bend of an arc: the control point lies this part of the segment length beside its middle. */
const ARC_BEND = 0.2;

/**
 * Roles of the symbology of a story map (review 3 of 27q4, §11): the places by role, the moving symbol, the line;
 * `common` (§24.5, 2027-01-02) is used for the places and the line without their own.
 */
export const SYMBOLOGY_ROLES = Object.freeze(['common', 'begin', 'transition', 'end', 'mover', 'line']);

/** The roles drawn with the common symbology when they have none of their own (the moving symbol is not one of them). */
export const DRAWN_ROLES = Object.freeze(['begin', 'transition', 'end', 'line']);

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
  return typeof value === 'string' && /^\d+(?::(?:(?:lt|lf)\d*|r[tf]?\d*(?:\.\d+)*):\d+)*:(?:rel)?\d+$/i.test(value.trim());
}

/** Geo field paths of a role (unique, trimmed). */
export function geoPaths(value) {
  return [...new Set((Array.isArray(value) ? value : []).filter(isGeoPath).map((item) => item.trim()))];
}

/**
 * The symbology of a story map by role (27q4 §11): `map.symbology.{common, begin, transition, end, mover, line}`; the older
 * `elementSymbology` gives begin, transition and end, the older `lineSymbology` the line. A missing role is null (the
 * default style of the map).
 *
 * @param {object} map `map` of the stored settings.
 * @returns {{common: object|null, begin: object|null, transition: object|null, end: object|null, mover: object|null, line: object|null}}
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
 * *Show in legend* (§24.5, 2027-01-02; was *Hide in legend*): the joined one is shown when one of them is; the fields of
 * the others get the mark `hideInLegend` (never stored), the title is made of the shown ones. The drawing is the same.
 *
 * @param {object|null} symbology A role symbology (`{symbol, thematic}` or a plain symbol).
 * @returns {object|null}
 */
export function combinedThematicSymbology(symbology) {
  if (!isObject(symbology) || !symbology.thematic) return symbology;
  const maps = (Array.isArray(symbology.thematic) ? symbology.thematic : [symbology.thematic]).filter(isObject);
  if (!maps.length) return symbology;
  const symbol = Object.assign({}, ...maps.map((theme) => (isObject(theme.symbol) ? theme.symbol : {})));
  const isHidden = (theme) => theme.showInLegend !== true;
  const fields = maps.flatMap((theme) => (Array.isArray(theme.fields) ? theme.fields : [])
    .map((field) => (isHidden(theme) && isObject(field) ? { ...field, hideInLegend: true } : field)));
  const visible = maps.filter((theme) => !isHidden(theme));
  const title = (visible.length ? visible : maps).map((theme) => theme.title).filter(Boolean).join(' + ');
  return { ...symbology, thematic: [{ ...(title ? { title } : {}), active: true, ...(visible.length ? { showInLegend: true } : {}), symbol, fields }] };
}

/**
 * The pattern of stored settings: `map.connect` (older values converted, connectValue), else the older
 * `map.places.connect` (true = path, false = none).
 *
 * @param {object} map `map` of the stored settings.
 * @param {boolean} [olderConnect] The older boolean (read by the model).
 * @returns {string} One of STORY_CONNECTS.
 */
export function normalizeConnect(map, olderConnect = false) {
  return connectValue(map?.connect) ?? (olderConnect ? 'path' : 'none');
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
 * @param {number} [duration] Animation duration (ms, `map.duration`): given to the steps without their own; the fades
 *        of a preset are not longer than it (0 = no animation), nor the flight than FLIGHT_MAX when a path or morph
 *        step follows. Own steps keep their durations.
 * @returns {Array<object>} Copies of the steps.
 */
export function animationSteps(animation, duration = null) {
  const custom = animation?.preset === 'custom' && Array.isArray(animation.steps);
  // no animation: places that fade out again would never be seen
  const preset = duration === 0 && animation?.preset === 'fade_in_out' ? 'none' : animation?.preset;
  const steps = custom ? animation.steps : (ANIMATION_PRESETS[preset] || ANIMATION_PRESETS.fly);
  // the path or morph step, which takes the animation duration
  const main = steps.some((step) => step.action !== 'fly' && step.duration == null);
  return steps.map((step) => {
    if (duration == null) return { ...step };
    const own = step.duration ?? (step.action === 'fly' && main && !custom ? FLIGHT_MAX : duration);
    return { ...step, duration: custom ? own : Math.min(own, duration) };
  });
}

/**
 * The steps of a preset for the places of one element (27q4 §28): *Fly and fade in* without a line shows the transition
 * places one after another (with a line: all at once, as the line joins them); *Fly, fade in and out* keeps the last
 * places the element has (the end places, else the last transition, else the begin places).
 *
 * @param {{preset: string}} animation normalizeAnimation.
 * @param {Array<object>} steps animationSteps.
 * @param {Array<object>} features elementFeatures of the element.
 * @returns {Array<object>}
 */
export function elementSteps(animation, steps, features) {
  const has = (...roles) => (features || []).some((feature) => roles.includes(feature.properties?.role || 'place'));
  if (animation?.preset === 'fly_fade' && !has('line')) {
    return steps.map((step) => (step.scope === 'transition' ? { ...step, sequence: true } : step));
  }
  if (animation?.preset === 'fade_in_out' && !has('end')) {
    const last = has('transition') ? 'transition' : 'begin';
    return steps.map((step) => (step.action === 'fade_in_out' && step.scope === last ? { ...step, keepLast: true } : step));
  }
  return steps;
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

/** Points of a smooth path: most per segment, and about the most of a whole line (a long digitised route gets fewer). */
const SMOOTH_POINTS = Object.freeze({ segment: 16, line: 1000 });

/**
 * One smooth curve through all the points (plan 27q4 §23): a centripetal Catmull-Rom spline, which makes no loops when
 * the points are at very different distances. The given points stay exactly as they are; two points are a straight line.
 *
 * @param {Array<number[]>} points [lng, lat], no point repeated one after another.
 * @returns {Array<number[]>}
 */
export function smoothPoints(points) {
  const segments = points.length - 1;
  const count = Math.min(SMOOTH_POINTS.segment, Math.floor(SMOOTH_POINTS.line / segments));
  if (segments < 2 || count < 2) return points;

  // a point before the first and after the last one, mirrored
  const mirrored = (end, next) => [2 * end[0] - next[0], 2 * end[1] - next[1]];
  const all = [mirrored(points[0], points[1]), ...points, mirrored(points[segments], points[segments - 1])];
  const knot = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
  const mix = (a, b, ta, tb, t) => [0, 1].map((axis) => (a[axis] * (tb - t) + b[axis] * (t - ta)) / (tb - ta));
  const result = [points[0]];

  for (let index = 0; index < segments; index += 1) {
    const [p0, p1, p2, p3] = all.slice(index, index + 4);
    const t1 = knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);

    for (let step = 1; step < count; step += 1) {
      const t = t1 + ((t2 - t1) * step) / count;
      const a1 = mix(p0, p1, 0, t1, t);
      const a2 = mix(p1, p2, t1, t2, t);
      const a3 = mix(p2, p3, t2, t3, t);
      result.push(mix(mix(a1, a2, 0, t2, t), mix(a2, a3, t1, t3, t), t1, t2, t));
    }

    result.push(p2);
  }

  return result;
}

/** Stages of the lines of an element: the begin forks, the main path (or the pairs), the end forks. */
export const LINE_STAGES = Object.freeze({ begin: 0, main: 1, end: 2 });

/** @returns {boolean} A node of a line is a path (a polyline transition: `[[lng, lat], …]`), not a point. */
const isPathNode = (node) => Array.isArray(node?.[0]);

/** @returns {number[]} The first point of a node. */
const nodeHead = (node) => (isPathNode(node) ? node[0] : node);

/** @returns {number[]} The last point of a node. */
const nodeTail = (node) => (isPathNode(node) ? node[node.length - 1] : node);

/**
 * The lines of the places of one element by their numbers (§17, 2026-12-11: rules of the Slavs dataset; review 6 §14),
 * as references to the places (`{role, index, part}`; `part`: `all` the whole place, `head` / `tail` its first / last
 * point). A place counts as one node, a polyline one too (review 8 §16; begin and end polylines too, §30).
 * - Without transitions: as many begins as ends → pairs; one begin → to every end; one end → from every begin;
 *   otherwise no line.
 * - With transitions: as many begins, transitions and ends → triplets begin[i] → transition[i] → end[i]; as many
 *   begins as transitions and more ends → triplets for the first ends, the other ends branch from the last
 *   transition. One begin and several transitions, all polylines, with at least as many ends (§19): each polyline is a
 *   route of its own begin → transition[i] → end[i], the other ends branch as well. Otherwise one shared path: every
 *   begin into the first transition, the transitions in order, the last one to every end (a single begin and a single
 *   end are on the main path).
 * - Only begins or only ends, several of them (§35): each polyline is a line of its own; points get no line.
 * Without begins or ends (other story maps) the transitions alone are the path. A fork starts at the last point of the
 * place it leaves and ends at the first point of the place it goes to; the whole place is on its own line.
 *
 * @param {Array<number[]|Array<number[]>>} begin Begin nodes (points or paths).
 * @param {Array<number[]|Array<number[]>>} transition Transition nodes, in order.
 * @param {Array<number[]|Array<number[]>>} end End nodes.
 * @returns {Array<{refs: Array<{role: string, index: number, part: string}>, stage: number}>} Lines, in their stage order.
 */
function placeLines(begin, transition, end) {
  const lines = [];
  const ref = (role, index, part = 'all') => ({ role, index, part });
  const add = (refs, stage) => lines.push({ refs, stage });
  if (!transition.length && begin.length > 1 && end.length > 1) {
    // pairs; unequal numbers are not supported (no line)
    if (begin.length === end.length) begin.forEach((node, index) => add([ref('begin', index), ref('end', index)], LINE_STAGES.main));
    return lines;
  }
  if (!transition.length && (!begin.length || !end.length) && begin.length + end.length > 1) {
    // nothing to connect: each polyline is a line of its own (a point is not a line, connectLines leaves it out)
    begin.forEach((node, index) => add([ref('begin', index)], LINE_STAGES.main));
    end.forEach((node, index) => add([ref('end', index)], LINE_STAGES.main));
    return lines;
  }
  const last = transition.length - 1;
  // one begin and several polylines: each polyline is a route of its own from the begin
  const ownRoutes = begin.length === 1 && transition.length > 1 && transition.every(isPathNode);
  if (transition.length && (begin.length === transition.length || ownRoutes) && end.length >= transition.length
      && (begin.length > 1 || end.length > 1)) {
    // independent triplets; the further ends branch from the last transition
    transition.forEach((node, index) => add([ref('begin', ownRoutes ? 0 : index), ref('transition', index), ref('end', index)], LINE_STAGES.main));
    end.slice(transition.length).forEach((node, index) => add([ref('transition', last, 'tail'), ref('end', transition.length + index)], LINE_STAGES.end));
    return lines;
  }
  // the begin forks: into the first transition (its first point), else into the single end
  const forkTo = transition.length ? ref('transition', 0, 'head') : (end.length === 1 ? ref('end', 0, 'head') : null);
  if (begin.length > 1 && forkTo) begin.forEach((node, index) => add([ref('begin', index), forkTo], LINE_STAGES.begin));
  // the main path (several begins into the single end without transitions: only the end, a line when it is a polyline)
  add([...(begin.length === 1 ? [ref('begin', 0)] : []), ...transition.map((node, index) => ref('transition', index)),
    ...(end.length === 1 ? [ref('end', 0)] : [])], LINE_STAGES.main);
  // the end forks: from the last transition (its last point), else from the single begin
  const forkFrom = transition.length ? ref('transition', last, 'tail') : (begin.length === 1 ? ref('begin', 0, 'tail') : null);
  if (end.length > 1 && forkFrom) end.forEach((node, index) => add([forkFrom, ref('end', index)], LINE_STAGES.end));
  return lines;
}

/** @returns {number[]|Array<number[]>} The node of a reference: the whole place, or its first / last point. */
function refNode(nodes, { role, index, part }) {
  const node = nodes[role]?.[index];
  if (part === 'head') return nodeHead(node);
  if (part === 'tail') return nodeTail(node);
  return node;
}

/**
 * The points of a line of nodes: the points of each path as they are, a connector between one node and the next
 * (straight, or a curve for arcs). Repeated points one after another are dropped.
 *
 * @param {Array<number[]|Array<number[]>>} nodes Points and paths.
 * @param {boolean} arc Curve the connectors.
 * @returns {Array<number[]>}
 */
function nodeCoordinates(nodes, arc) {
  const points = [];
  const push = (point) => {
    const last = points[points.length - 1];
    if (!last || last[0] !== point[0] || last[1] !== point[1]) points.push(point);
  };
  for (const node of nodes) {
    if (!node) continue;
    const own = isPathNode(node) ? node : [node];
    if (!own.length) continue;
    if (points.length && arc) for (const point of curvePoints(points[points.length - 1], own[0]).slice(1)) push(point);
    for (const point of own) push(point);
  }
  return points;
}

/**
 * The lines of one story element by its pattern (plan 27q4 §4, review 6 §14). A pattern draws within the element only
 * (§8.1); `arc` and `arc_noarrow` curve each connector between places. A polyline place is followed as it is (review 8
 * §16; begin and end polylines too, §30): the line comes to its first point and goes on from its last point. `smooth`
 * and `smooth_noarrow` make one curve through all points of a line, those of a polyline too (§23).
 *
 * @param {string} type One of STORY_CONNECTS (older values are converted).
 * @param {Array<number[]|Array<number[]>>} begin Begin points ([lng, lat]; a polygon gives its centre) or paths.
 * @param {Array<number[]|Array<number[]>>} transition Transition points, or paths (`[[lng, lat], …]`), in order.
 * @param {Array<number[]|Array<number[]>>} end End points or paths.
 * @returns {Array<{coordinates: Array<number[]>, stage: number, places: Array<{role: string, index: number,
 *          whole: boolean}>}>} Lines (none for `none`); `places`: the places on the line (`whole`: all of it, else one
 *          point of it), by role and index in the lists given.
 */
export function connectLines(type, begin = [], transition = [], end = []) {
  const pattern = connectValue(type) ?? 'none';
  if (pattern === 'none') return [];
  const arc = pattern.startsWith('arc');
  const smooth = pattern.startsWith('smooth');
  const nodes = { begin, transition, end };
  return placeLines(begin, transition, end)
    .map(({ refs, stage }) => ({
      coordinates: nodeCoordinates(refs.map((item) => refNode(nodes, item)), arc),
      stage,
      places: refs.map(({ role, index, part }) => ({ role, index, whole: part === 'all' }))
    }))
    .filter((line) => line.coordinates.length > 1)
    .map((line) => (smooth ? { ...line, coordinates: smoothPoints(line.coordinates) } : line));
}

/**
 * The lines of one story element as one geometry (connectLines).
 *
 * @returns {object|null} GeoJSON LineString / MultiLineString, or null without a line.
 */
export function connectGeometry(type, begin = [], transition = [], end = []) {
  const lines = connectLines(type, begin, transition, end).map((line) => line.coordinates);
  if (!lines.length) return null;
  return lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines };
}

/**
 * The lines that end where no other line goes on (they get the arrows, review 6 §14): not the begin forks that meet at
 * the first transition, not the main path when end forks go on from its end.
 *
 * @param {Array<{coordinates: Array<number[]>}>} lines connectLines.
 * @returns {Array<object>} Some of the lines.
 */
export function finalLines(lines) {
  const key = (point) => `${point[0]},${point[1]}`;
  // a round trip (end = begin) still has its arrow: only the starts of the other lines count
  return lines.filter((line) => {
    const last = key(line.coordinates[line.coordinates.length - 1]);
    return !lines.some((other) => other !== line && key(other.coordinates[0]) === last);
  });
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
 *   symbology: {common, begin, transition, end, mover, line}, clearPrevious}` (`animation` a preset name or `{preset, steps}`;
 *   `clearPrevious`: the element begins a new part of the story, the places before it are hidden);
 * - the older text: lines or parts separated by `;` or `,`: `connect: arc` / `animation: draw_path` (also `=`).
 * Unknown names are ignored; the JSON of the legacy story map (a list of actions) gives nothing.
 *
 * @param {string|string[]|null} value The field value (the first one is read).
 * @returns {{places?: object, connect?: string, animation?: {preset: string, steps?: Array<object>}, duration?: number,
 *          symbology?: object, clearPrevious?: boolean}} Only what the element has.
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
  const connect = connectValue(stored.connect);
  if (connect) result.connect = connect;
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
  // a new part of the story (review 9, 2026-12-12): the places of the elements before it are hidden
  if (stored.clearPrevious === true) result.clearPrevious = true;
  return result;
}

/**
 * The map settings for one element: its own values (elementMapSettings) over those of the story map — places as a
 * whole, the symbology per role. The common symbology is resolved here, level by level: own role, own common, role of
 * the story map, its common (§24.5); the result has no `common`.
 *
 * @param {object} map Normalised `map` of the story map.
 * @param {object} [own] `element.map`.
 * @returns {object} A `map` like the one of the story map.
 */
export function effectiveMap(map, own = null) {
  const base = map || {};
  const symbology = base.symbology || normalizeSymbology(base);
  const mine = own?.symbology || {};
  const resolved = { mover: mine.mover ?? symbology.mover ?? null };
  for (const role of DRAWN_ROLES) resolved[role] = mine[role] ?? mine.common ?? symbology[role] ?? symbology.common ?? null;
  if (!own || !Object.keys(own).length) return { ...base, symbology: resolved };
  return {
    ...base,
    places: own.places || base.places,
    connect: own.connect ?? base.connect,
    animation: own.animation ?? base.animation,
    duration: own.duration ?? base.duration,
    symbology: resolved
  };
}
