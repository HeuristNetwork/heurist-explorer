/**
 * @file polygonParts.js
 * @brief The parts of a polygon for the morph of a story map (plan 41 §12): a multi-polygon morphs its largest part
 *        into the largest part of the target, its other parts stay and fade out. Plain arrays, no Leaflet.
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

/**
 * The area of a ring (shoelace, in the units of the points).
 *
 * @param {Array<Array<number>>} ring [x, y] points
 * @returns {number}
 */
export function ringArea(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  let sum = 0;

  for (let index = 0; index < ring.length; index += 1) {
    const point = ring[index];
    const next = ring[(index + 1) % ring.length];
    sum += point[0] * next[1] - next[0] * point[1];
  }

  return Math.abs(sum) / 2;
}

/**
 * The parts of nested polygon coordinates: each part is a list of rings (outer ring first, then the holes). A ring,
 * a polygon (rings) or a multi-polygon (polygons) are accepted. A point is any non-array value (a Leaflet LatLng) or
 * an array of numbers.
 *
 * @param {Array} coordinates
 * @returns {Array<Array<Array>>} parts
 */
export function polygonParts(coordinates) {
  const isPoint = (value) => !Array.isArray(value) || typeof value[0] === 'number';
  if (!Array.isArray(coordinates) || !coordinates.length) return [];
  if (isPoint(coordinates[0])) return [[coordinates]];
  if (isPoint(coordinates[0][0])) return [coordinates];
  return coordinates.filter((part) => Array.isArray(part) && part.length);
}

/**
 * The index of the part with the largest outer ring.
 *
 * @param {Array<Array<Array>>} parts
 * @param {(point: *) => Array<number>} [toXY] [x, y] of a point (default: the point itself)
 * @returns {number} -1 without parts
 */
export function largestPartIndex(parts, toXY = (point) => point) {
  let best = -1;
  let bestArea = -1;

  parts.forEach((part, index) => {
    const area = ringArea((part?.[0] || []).map(toXY));
    if (area > bestArea) {
      best = index;
      bestArea = area;
    }
  });

  return best;
}

/**
 * The outer ring of the largest part of a GeoJSON polygon geometry ([lng, lat] points), or null.
 *
 * @param {object} geometry Polygon or MultiPolygon
 * @returns {Array<Array<number>>|null}
 */
export function largestOuterRing(geometry) {
  if (geometry?.type !== 'Polygon' && geometry?.type !== 'MultiPolygon') return null;
  const parts = geometry.type === 'Polygon' ? [geometry.coordinates || []] : (geometry.coordinates || []);
  const index = largestPartIndex(parts);
  return index < 0 ? null : (parts[index][0] || null);
}
