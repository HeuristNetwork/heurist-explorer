/**
 * @file LeafletLayerAnimation.js
 * @brief One animation step on a rendered Leaflet layer (story map, plan 27q4 §5.2): hide / show, fade in / out (also one feature after another), style,
 *        draw the line (SVG stroke dash), follow the path (a marker moved along the line) and morph (the polygons take
 *        the shape of the target polygons with flubber, loaded on the first morph; split and merge). A step resolves when it has run; an
 *        aborted step jumps to its end state.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-map
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import L from 'leaflet';
import { lineLength, pointAlong } from '#shared/widgets/storymap/storyMapPatterns.js';
import { morphShapes, planMorph, polygonParts } from './polygonParts.js';

/** Duration of a step without one (ms). */
const DEFAULT_DURATION = 600;

/** The parts of the time of *fade in and out*: in, and out at the end; between them the place is fully shown. */
const FADE_PART = 0.3;

/** The opacity a child had before the animation (its style): fades go up to it again. */
const baseOpacity = new WeakMap();

/** The features a `filter` step took out of a layer group (they are put back by a later filter). */
const filteredOut = new WeakMap();

/**
 * @private Only the features of the given story elements stay in the layer (27q4 §15: the places a story map keeps up
 * to the current element): the others are taken out of the group — not drawn, not clickable — and put back when
 * their element is in a later list. A layer added hidden (`startHidden`) is shown.
 */
function filterLayer(entry, ids) {
  const group = entry?.layer;
  if (typeof group?.eachLayer !== 'function' || typeof group.removeLayer !== 'function') return;
  const shown = new Set((Array.isArray(ids) ? ids : []).map(Number));
  const children = [...(filteredOut.get(group) || [])];
  group.eachLayer((child) => children.push(child));
  const hidden = [];
  for (const child of children) {
    const visible = shown.has(Number(child.feature?.properties?.story_ID));
    const member = group.hasLayer(child);
    if (visible && !member) group.addLayer(child);
    else if (!visible && member) group.removeLayer(child);
    if (!visible) hidden.push(child);
  }
  filteredOut.set(group, hidden);
  setVisibility(leafLayers(group), 1);
}

/** @returns {number} Ease in and out. */
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);

/**
 * Run `update(t)` for t from 0 to 1 over the duration (requestAnimationFrame); an abort jumps to 1.
 *
 * @param {number} duration ms
 * @param {(t: number) => void} update
 * @param {AbortSignal|null} signal
 * @returns {Promise<void>}
 */
function tween(duration, update, signal) {
  return new Promise((resolve) => {
    const ms = Math.max(0, Number(duration) || 0);
    const raf = globalThis.requestAnimationFrame;
    if (!ms || signal?.aborted || typeof raf !== 'function') {
      update(1);
      resolve();
      return;
    }
    const start = globalThis.performance?.now?.() ?? Date.now();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      update(1);
      resolve();
    };
    signal?.addEventListener('abort', finish, { once: true });
    const frame = (now) => {
      if (done) return;
      const t = Math.min(1, (now - start) / ms);
      if (t >= 1) {
        finish();
        return;
      }
      update(ease(t));
      raf(frame);
    };
    raf(frame);
  });
}

/**
 * The leaf layers of a layer (markers, circle markers, paths): groups (GeoJSON, feature groups, clusters) are opened.
 *
 * @param {object} layer
 * @returns {Array<object>}
 */
export function leafLayers(layer) {
  if (!layer) return [];
  if (!(layer instanceof L.Path) && !(layer instanceof L.Marker) && typeof layer.eachLayer === 'function') {
    const result = [];
    layer.eachLayer((child) => result.push(...leafLayers(child)));
    return result;
  }
  return [layer];
}

/** @private The opacity of a child before any animation. */
function baseOf(child) {
  if (!baseOpacity.has(child)) {
    const options = child.options || {};
    baseOpacity.set(child, { opacity: options.opacity ?? 1, fillOpacity: options.fillOpacity ?? 0.2 });
  }
  return baseOpacity.get(child);
}

/** @private A part (0-1) of the base opacity on every child. */
function setVisibility(children, factor) {
  for (const child of children) {
    const base = baseOf(child);
    if (child instanceof L.Marker) child.setOpacity(factor);
    else if (typeof child.setStyle === 'function') child.setStyle({ opacity: base.opacity * factor, fillOpacity: base.fillOpacity * factor });
  }
}

/**
 * @private The leaf layers of each feature of a layer, in the order of the features (a multi-point or a geometry
 * collection has several).
 */
function featureChildren(layer) {
  if (typeof layer?.eachLayer !== 'function') return [leafLayers(layer)];
  const result = [];
  layer.eachLayer((child) => result.push(leafLayers(child)));
  return result.filter((children) => children.length);
}

/**
 * @private Fade in, or fade in and out (story map, plan 27q4 §28): all children at once, or with `sequence` one feature
 * after another, each in the duration of the step. `keepLast`: the last one (without `sequence` all) does not fade out.
 */
async function fade(entry, children, { out = false, sequence = false, keepLast = false, duration, signal }) {
  const groups = sequence ? featureChildren(entry?.layer) : [children];
  for (const [index, group] of groups.entries()) {
    const stays = !out || (keepLast && index === groups.length - 1);
    await tween(duration, (t) => {
      const rise = out ? Math.min(1, t / FADE_PART) : t;
      setVisibility(group, stays ? rise : Math.min(rise, (1 - t) / FADE_PART));
    }, signal);
  }
}

/** @private The [lng, lat] lines of a polyline (a multi-line gives each part). */
function linesOf(polyline) {
  const latlngs = polyline.getLatLngs();
  const parts = Array.isArray(latlngs[0]) ? latlngs : [latlngs];
  return parts.map((part) => (Array.isArray(part[0]) ? part[0] : part).map((point) => [point.lng, point.lat]));
}

/**
 * @private The polylines of the layer (not polygons) by the `stage` of their feature (story map, plan 27q4 §14: begin
 * forks, main path, end forks), each stage with its part of the duration by the length of its longest line.
 *
 * @returns {Array<{lines: Array<object>, duration: number}>} In stage order.
 */
function lineStages(children, duration) {
  const byStage = new Map();
  for (const child of children) {
    if (!(child instanceof L.Polyline) || child instanceof L.Polygon) continue;
    const stage = Number(child.feature?.properties?.stage) || 0;
    if (!byStage.has(stage)) byStage.set(stage, []);
    byStage.get(stage).push(child);
  }
  const stages = [...byStage.keys()].sort((a, b) => a - b).map((stage) => {
    const lines = byStage.get(stage);
    return { lines, length: Math.max(0, ...lines.flatMap((line) => linesOf(line).map(lineLength))) };
  });
  const total = stages.reduce((sum, stage) => sum + stage.length, 0);
  return stages.map((stage) => ({
    lines: stage.lines, duration: total ? (duration * stage.length) / total : duration / stages.length
  }));
}

/**
 * @private Draw the lines: the SVG dash offset goes from the length to 0 (Canvas renderer: a fade). The stages of a
 * story map one after the other, the lines of one stage at the same time.
 */
async function drawLine(children, duration, signal) {
  const lines = children.filter((child) => child instanceof L.Polyline);
  const paths = lines.map((child) => child._path).filter((path) => typeof path?.getTotalLength === 'function');
  // a layer of markers only (the arrows of a story map): they appear when the line is drawn
  if (!lines.length && children.length && children.every((child) => child instanceof L.Marker)) {
    setVisibility(children, 0);
    await tween(duration, () => {}, signal);
    setVisibility(children, 1);
    return;
  }
  setVisibility(children, 1);
  if (!paths.length) {
    setVisibility(children, 0);
    await tween(duration, (t) => setVisibility(children, t), signal);
    return;
  }
  const dash = (path, offset) => {
    path.style.strokeDasharray = offset == null ? '' : `${path.getTotalLength()}`;
    path.style.strokeDashoffset = offset == null ? '' : `${offset}`;
  };
  // every line not drawn yet: hidden by its dash
  paths.forEach((path) => dash(path, path.getTotalLength()));
  // the arrow heads (filled polygons) appear at the end
  const heads = lines.filter((child) => child instanceof L.Polygon);
  setVisibility(heads, 0);
  for (const stage of lineStages(children, duration)) {
    const drawn = stage.lines.map((child) => child._path).filter((path) => typeof path?.getTotalLength === 'function');
    const lengths = drawn.map((path) => path.getTotalLength());
    await tween(stage.duration, (t) => drawn.forEach((path, index) => {
      path.style.strokeDashoffset = `${lengths[index] * (1 - t)}`;
    }), signal);
  }
  paths.forEach((path) => dash(path, null));
  setVisibility(heads, 1);
}

/** @private The moving marker without a symbology of its own: a white circle filled with the colour of the line. */
function defaultMover(latlng, line, paneName) {
  return L.circleMarker(latlng, {
    radius: 7, color: '#ffffff', weight: 2, opacity: 1, fillColor: line?.options?.color || '#d7301f', fillOpacity: 1,
    pane: paneName || undefined
  });
}

/**
 * @private Markers move along the lines of the layer: one per line, the stages of a story map one after the other
 * (plan 27q4 §14: the begin forks meet at the first transition, one marker goes along the main path, then one per end
 * fork). The markers of a stage are removed when the next one starts; the last ones stay at their ends (removed with
 * the layer). With a symbology (the moving symbol, §11) the marker is drawn as any point of the map: image, icon font,
 * record type icon (of the record of the line) or circle (`createMarker`, item 20j).
 */
async function followPath(entry, children, duration, signal, createMarker = null) {
  const group = typeof entry.layer.addLayer === 'function' ? entry.layer : null;
  let markers = [];
  // an abort: each remaining stage jumps to its end (tween)
  for (const stage of lineStages(children, duration)) {
    const routes = stage.lines.flatMap((source) => linesOf(source).map((line) => ({ source, line }))).filter(({ line }) => line.length > 1);
    if (!routes.length) continue;
    for (const marker of markers) group?.removeLayer(marker);
    markers = routes.map(({ source, line }) => {
      const latlng = L.latLng(line[0][1], line[0][0]);
      const marker = createMarker?.(source.feature, latlng) || defaultMover(latlng, source, entry.paneName);
      // above the line of the same pane; no click and no keyboard focus
      Object.assign(marker.options, { interactive: false, keyboard: false, zIndexOffset: 100000 });
      group?.addLayer(marker);
      return marker;
    });
    await tween(stage.duration, (t) => routes.forEach(({ line }, index) => {
      const point = pointAlong(line, t);
      if (point) markers[index].setLatLng([point[1], point[0]]);
    }), signal);
  }
}

/**
 * @private Morph: the polygons of the layer take the shape of the target polygons (flubber, a lazy chunk): one into one,
 * one into several (split), several into one (merge) or in pairs (plan 27q4 §27; what changes into what: planMorph). The parts of a
 * multi-polygon that do not take part (plan 41 §12) fade out meanwhile, in temporary polygons of the same style. At the
 * end the first polygon is all targets, with their other parts and holes, and the others are empty: the start of a next
 * morph (§26).
 */
async function morph(entry, children, targets, duration, signal) {
  const hasRing = (part) => part?.[0]?.length > 2;
  const toXY = (point) => [point.lng, point.lat];
  const polygons = children.filter((child) => child instanceof L.Polygon)
    .map((polygon) => ({ polygon, parts: polygonParts(polygon.getLatLngs()).filter(hasRing), fillRule: polygon.options.fillRule }))
    .filter((item) => item.parts.length);
  const after = targets.filter((target) => /^(Multi)?Polygon$/.test(target?.type || ''))
    .map((target) => polygonParts(target.coordinates).filter(hasRing));
  const plans = planMorph(polygons.map((item) => item.parts.map((part) => [part[0].map(toXY)])), after);
  if (!plans.length) return;
  const flubber = await import('flubber');
  const shapes = plans.flatMap((plan) => morphShapes(flubber, plan));
  const moving = plans.flatMap((plan) => plan.from);
  const group = typeof entry?.layer?.addLayer === 'function' ? entry.layer : null;
  const rest = [];
  polygons.forEach(({ polygon, parts }, source) => {
    const others = parts.filter((part, index) => !moving.some((item) => item.source === source && item.part === index));
    if (!others.length || !group) return;
    const fading = L.polygon(others, { ...polygon.options, interactive: false });
    group.addLayer(fading);
    rest.push({ fading, base: baseOf(polygon) });
  });
  setVisibility(polygons.map((item) => item.polygon), 1);
  // the pieces of one polygon may cross on the way: no holes there
  polygons.forEach(({ polygon }) => polygon.setStyle({ fillRule: 'nonzero' }));
  await tween(duration, (t) => {
    polygons.forEach(({ polygon }, source) => {
      polygon.setLatLngs(shapes.filter((shape) => shape.source === source)
        .map((shape) => [shape.at(t).map((point) => [point[1], point[0]])]));
    });
    rest.forEach(({ fading, base }) => fading.setStyle({ opacity: base.opacity * (1 - t), fillOpacity: base.fillOpacity * (1 - t) }));
  }, signal);
  rest.forEach(({ fading }) => group.removeLayer(fading));
  polygons.forEach(({ polygon, fillRule }, index) => {
    polygon.setStyle({ fillRule: fillRule || 'evenodd' });
    polygon.setLatLngs(index ? [] : L.GeoJSON.coordsToLatLngs(after.flat(), 2));
  });
}

/**
 * One animation step on a registered layer entry of LeafletMapAdapter.
 *
 * @param {object} entry The layer entry (`layer`, `paneName`).
 * @param {{action: string, duration?: number, style?: object, target?: object, targets?: object[], ids?: number[], sequence?: boolean,
 *        keepLast?: boolean}} step `hide`, `show`,
 *        `fade_in` (`sequence`: one feature after another), `fade_in_out` (also `keepLast`: the last one stays),
 *        `fade_out`, `style`, `draw_line`, `follow_path`, `morph` (`target`, or
 *        `targets`: polygon geometries), `filter` (`ids`: the story elements whose features stay).
 * @param {{signal?: AbortSignal|null, createMarker?: Function|null}} [options] `createMarker(feature, latlng)`: a marker
 *        in the symbol of the step (`follow_path` with `style`).
 * @returns {Promise<boolean>} False for an unknown action.
 */
export async function animateLeafletLayer(entry, step, { signal = null, createMarker = null } = {}) {
  const children = leafLayers(entry?.layer);
  const duration = step?.duration ?? DEFAULT_DURATION;
  switch (step?.action) {
    case 'hide':
      setVisibility(children, 0);
      return true;
    case 'show':
      setVisibility(children, 1);
      return true;
    case 'fade_in':
      await fade(entry, children, { sequence: step.sequence === true, duration, signal });
      return true;
    case 'fade_in_out':
      await fade(entry, children, { out: true, sequence: step.sequence === true, keepLast: step.keepLast === true, duration, signal });
      return true;
    case 'fade_out':
      await tween(duration, (t) => setVisibility(children, 1 - t), signal);
      return true;
    case 'style':
      for (const child of children) if (typeof child.setStyle === 'function' && step.style) child.setStyle(step.style);
      return true;
    case 'draw_line':
      await drawLine(children, duration, signal);
      return true;
    case 'follow_path':
      await followPath(entry, children, duration, signal, step.style ? createMarker : null);
      return true;
    case 'morph':
      await morph(entry, children, step.targets || [step.target], duration, signal);
      return true;
    case 'filter':
      filterLayer(entry, step.ids);
      return true;
    default:
      return false;
  }
}
