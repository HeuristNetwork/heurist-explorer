/**
 * @file LeafletLayerAnimation.js
 * @brief One animation step on a rendered Leaflet layer (story map, plan 27q4 §5.2): hide / show, fade in / out, style,
 *        draw the line (SVG stroke dash), follow the path (a marker moved along the line) and morph (the polygon takes
 *        the shape of a target polygon with flubber, loaded on the first morph). A step resolves when it has run; an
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
import { pointAlong } from '#shared/widgets/storymap/storyMapPatterns.js';
import { largestOuterRing, largestPartIndex, polygonParts } from './polygonParts.js';

/** Duration of a step without one (ms). */
const DEFAULT_DURATION = 600;

/** The opacity a child had before the animation (its style): fades go up to it again. */
const baseOpacity = new WeakMap();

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

/** @private The [lng, lat] points of the first line of the layer. */
function firstLine(children) {
  const line = children.find((child) => child instanceof L.Polyline && !(child instanceof L.Polygon));
  if (!line) return null;
  let latlngs = line.getLatLngs();
  while (Array.isArray(latlngs[0])) latlngs = latlngs[0];
  return latlngs.map((point) => [point.lng, point.lat]);
}

/** @private Draw the lines: the SVG dash offset goes from the length to 0 (Canvas renderer: a fade). */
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
  const lengths = paths.map((path) => path.getTotalLength());
  paths.forEach((path, index) => {
    path.style.strokeDasharray = `${lengths[index]}`;
    path.style.strokeDashoffset = `${lengths[index]}`;
  });
  // the arrow heads (filled polygons) appear at the end
  const heads = lines.filter((child) => child instanceof L.Polygon);
  setVisibility(heads, 0);
  await tween(duration, (t) => paths.forEach((path, index) => {
    path.style.strokeDashoffset = `${lengths[index] * (1 - t)}`;
  }), signal);
  paths.forEach((path) => {
    path.style.strokeDasharray = '';
    path.style.strokeDashoffset = '';
  });
  setVisibility(heads, 1);
}

/**
 * @private The options of the moving circle marker: the symbology of the step (the moving symbol of the story map,
 * plan 27q4 §11; a symbology `{symbol}` or a symbol), else white with the colour of the line.
 */
function moverOptions(own, lineStyle) {
  const symbol = own?.symbol && typeof own.symbol === 'object' ? own.symbol : (own || {});
  const number = (value, fallback) => (Number.isFinite(Number(value)) && value !== '' && value != null ? Number(value) : fallback);
  const size = number(symbol.iconSize ?? symbol.radius * 2, 14);
  return {
    radius: Math.max(2, size / 2),
    color: symbol.color || '#ffffff',
    weight: number(symbol.weight, 2),
    opacity: number(symbol.opacity, 1),
    fillColor: symbol.fillColor || symbol.color || lineStyle.color || '#d7301f',
    fillOpacity: number(symbol.fillOpacity, 1)
  };
}

/** @private A marker moves along the first line of the layer and stays at its end (removed with the layer). */
async function followPath(entry, children, duration, signal, style = null) {
  const line = firstLine(children);
  if (!line || line.length < 2) return;
  const marker = L.circleMarker([line[0][1], line[0][0]], {
    ...moverOptions(style, children[0]?.options || {}), pane: entry.paneName || undefined, interactive: false
  });
  const group = typeof entry.layer.addLayer === 'function' ? entry.layer : null;
  if (group) group.addLayer(marker);
  await tween(duration, (t) => {
    const point = pointAlong(line, t);
    if (point) marker.setLatLng([point[1], point[0]]);
  }, signal);
}

/**
 * @private Morph: the polygon of the layer takes the shape of the target polygon (flubber, a lazy chunk). Multi-polygons
 * (plan 41 §12): the largest part of the layer morphs into the largest part of the target; the other parts of the
 * layer fade out meanwhile (in a temporary polygon of the same style, removed at the end).
 */
async function morph(entry, children, target, duration, signal) {
  const polygon = children.find((child) => child instanceof L.Polygon);
  const to = largestOuterRing(target);
  if (!polygon || !to) return;
  const toXY = (point) => [point.lng, point.lat];
  const parts = polygonParts(polygon.getLatLngs());
  const index = largestPartIndex(parts, toXY);
  const ring = index < 0 ? [] : parts[index][0].map(toXY);
  if (ring.length < 3) return;
  const others = parts.filter((part, partIndex) => partIndex !== index);
  const { interpolate } = await import('flubber');
  // a segment length in degrees: about 1/50 of the larger shape
  const size = Math.max(...[ring, to].map((points) => {
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  }));
  const shape = interpolate(ring, to, { string: false, maxSegmentLength: size / 50 || 0.01 });
  const group = typeof entry?.layer?.addLayer === 'function' ? entry.layer : null;
  const base = baseOf(polygon);
  let rest = null;
  if (others.length && group) {
    rest = L.polygon(others, { ...polygon.options, interactive: false });
    group.addLayer(rest);
  }
  const keep = rest ? [] : others;
  setVisibility([polygon], 1);
  await tween(duration, (t) => {
    const points = (t >= 1 ? to : shape(t)).map((point) => [point[1], point[0]]);
    polygon.setLatLngs(keep.length ? [[points], ...keep] : points);
    rest?.setStyle({ opacity: base.opacity * (1 - t), fillOpacity: base.fillOpacity * (1 - t) });
  }, signal);
  if (rest) group.removeLayer(rest);
}

/**
 * One animation step on a registered layer entry of LeafletMapAdapter.
 *
 * @param {object} entry The layer entry (`layer`, `paneName`).
 * @param {{action: string, duration?: number, style?: object, target?: object}} step `hide`, `show`, `fade_in`,
 *        `fade_out`, `style`, `draw_line`, `follow_path`, `morph`.
 * @param {{signal?: AbortSignal|null}} [options]
 * @returns {Promise<boolean>} False for an unknown action.
 */
export async function animateLeafletLayer(entry, step, { signal = null } = {}) {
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
      await tween(duration, (t) => setVisibility(children, t), signal);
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
      await followPath(entry, children, duration, signal, step.style || null);
      return true;
    case 'morph':
      await morph(entry, children, step.target, duration, signal);
      return true;
    default:
      return false;
  }
}
