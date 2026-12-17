/**
 * @file connectSamples.js
 * @brief Sample pictures (SVG) of the rules of *Connect the places* (plan 27q4 §24): one path, several begins or ends,
 *        pairs, separate routes, a polyline transition. The lines and arrows come from the functions the map uses
 *        (connectLines, finalLines, arrowPoints), so a picture always shows what the map draws for the chosen value.
 *
 *   field.helpPicture = (value) => connectSamples(value);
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

import { $HR } from '../../ui/i18n/HResource.js';
import { ARROW_CONNECTS, arrowPoints, connectLines, connectValue, finalLines } from './storyMapPatterns.js';
import './connectSamples.css';

/** Size of a picture in its own units; the y of the places goes up, as a latitude. */
const SIZE = Object.freeze({ width: 100, height: 60 });

/** The samples: places by role ([x, y]; a transition may be a path). */
export const CONNECT_SAMPLES = Object.freeze([
  { id: 'path', label: 'One path', begin: [[10, 15]], transition: [[38, 45], [64, 18]], end: [[90, 42]] },
  { id: 'begins', label: 'Several begin places', begin: [[10, 10], [10, 30], [10, 50]], transition: [[52, 30]], end: [[90, 30]] },
  { id: 'ends', label: 'Several end places', begin: [[10, 30]], transition: [[48, 30]], end: [[90, 10], [90, 30], [90, 50]] },
  { id: 'pairs', label: 'Pairs (as many ends as begins)', begin: [[10, 12], [10, 46]], transition: [], end: [[90, 18], [90, 52]] },
  { id: 'routes', label: 'Separate routes (the same numbers)', begin: [[10, 10], [10, 38]], transition: [[50, 22], [50, 50]], end: [[90, 10], [90, 38]] },
  { id: 'polyline', label: 'A drawn route as transition', begin: [[10, 12]], transition: [[[28, 24], [38, 46], [56, 46], [68, 26]]], end: [[90, 42]] }
]);

/** @returns {string} A coordinate for the SVG (y down). */
const point = ([x, y]) => `${Math.round(x * 10) / 10},${Math.round((SIZE.height - y) * 10) / 10}`;

/**
 * The SVG of one sample.
 *
 * @param {object} sample One of CONNECT_SAMPLES.
 * @param {string} connect One of STORY_CONNECTS.
 * @returns {string} SVG markup (numbers and class names only).
 */
export function connectSampleSvg(sample, connect) {
  const lines = connectLines(connect, sample.begin, sample.transition, sample.end);
  const parts = lines.map((line) => `<polyline class="is-line" points="${line.coordinates.map(point).join(' ')}"/>`);
  if (ARROW_CONNECTS.includes(connect)) {
    for (const line of finalLines(lines)) {
      for (const arrow of arrowPoints({ type: 'LineString', coordinates: line.coordinates })) {
        // the tip stops before the place, so that both are seen
        parts.push(`<path class="is-arrow" d="M0,4 L4,13 L0,11 L-4,13 Z" transform="translate(${point(arrow.coordinates)}) rotate(${arrow.bearing})"/>`);
      }
    }
  }
  for (const role of ['begin', 'transition', 'end']) {
    for (const place of sample[role]) {
      // a drawn route has its line already; its points are small
      const points = Array.isArray(place[0]) ? place : [place];
      for (const item of points) {
        const [cx, cy] = point(item).split(',');
        parts.push(`<circle class="is-${role}" cx="${cx}" cy="${cy}" r="${points.length > 1 ? 1.8 : 4}"/>`);
      }
    }
  }
  return `<svg viewBox="0 0 ${SIZE.width} ${SIZE.height}" aria-hidden="true" focusable="false">${parts.join('')}</svg>`;
}

/**
 * The pictures for a value of *Connect the places*, with a caption each and the colours of the places.
 *
 * @param {*} value The chosen value; empty (the value of the story map) shows the straight path.
 * @returns {HTMLElement|null} Null for *No line*.
 */
export function connectSamples(value) {
  const first = [value ?? ''].flat()[0];
  const connect = first == null || first === '' ? 'path' : connectValue(first) ?? 'none';
  if (connect === 'none') return null;
  const host = document.createElement('div');
  host.className = 'h-connect-samples';
  for (const sample of CONNECT_SAMPLES) {
    const figure = document.createElement('figure');
    figure.dataset.sample = sample.id;
    const picture = document.createElement('div');
    picture.innerHTML = connectSampleSvg(sample, connect);
    const caption = document.createElement('figcaption');
    caption.textContent = $HR(sample.label);
    figure.append(picture, caption);
    host.append(figure);
  }
  const legend = document.createElement('div');
  legend.className = 'h-connect-samples-legend';
  for (const [role, label] of [['begin', 'Begin'], ['transition', 'Transition'], ['end', 'End']]) {
    const item = document.createElement('span');
    item.className = `is-${role}`;
    item.textContent = $HR(label);
    legend.append(item);
  }
  host.append(legend);
  return host;
}
