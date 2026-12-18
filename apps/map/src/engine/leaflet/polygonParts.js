/**
 * @file polygonParts.js
 * @brief The parts of a polygon for the morph of a story map (plan 41 §12): a multi-polygon morphs its largest part
 *        into the largest part of the target, its other parts stay and fade out; one shape splits into several and
 *        several merge into one (plan 27q4 §27). Plain arrays, no Leaflet.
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

/** A part smaller than this share of the largest part of its polygon (a small island) does not split or merge: it fades. */
const MIN_PART_SHARE = 0.1;

/** The most points of a shape that is cut into pieces: the time of the cut grows with their square. */
const MAX_CUT_POINTS = 300;

/** @private The outer rings ([x, y]) of the parts that take part in a morph, the largest first. */
function mainRings(parts) {
  const rings = parts.map((part, index) => ({ index, ring: part[0], area: ringArea(part[0]) }))
    .sort((a, b) => b.area - a.area);
  return rings.filter((item) => item.area >= rings[0].area * MIN_PART_SHARE);
}

/**
 * @private Which polygons change together: several into several go in pairs by their order, as the connection of points.
 * More targets: the last source takes the largest of the targets left (the others just appear at the end); more
 * sources: the sources left merge into the last target.
 *
 * @param {Array<Array<object>>} before Rings of each source.
 * @param {Array<Array<object>>} after Rings of each target.
 * @returns {Array<{before: Array<Array<object>>, after: Array<Array<object>>}>}
 */
function morphGroups(before, after) {
  if (before.length < 2 || after.length < 2) return [{ before, after }];
  const last = Math.min(before.length, after.length) - 1;
  const size = (rings) => rings.reduce((sum, item) => sum + item.area, 0);
  const groups = before.slice(0, last).map((rings, index) => ({ before: [rings], after: [after[index]] }));
  const largest = after.slice(last).reduce((best, rings) => (size(rings) > size(best) ? rings : best));
  groups.push({ before: before.slice(last), after: [largest] });
  return groups;
}

/**
 * What changes into what in a morph (plan 27q4 §27): one ring into one, one into several (split) or several into one
 * (merge); several polygons into several: in pairs (morphGroups). A multi-polygon takes part with its large parts; when
 * both sides still have several rings, the side of one polygon keeps only its largest part.
 *
 * @param {Array<Array<Array>>} sources The parts of each polygon now ([x, y] points).
 * @param {Array<Array<Array>>} targets The parts of each polygon to become.
 * @returns {Array<{from: Array<{source: number, part: number, ring: Array}>, to: Array<Array>}>} The changes that run
 *          together; empty: nothing to morph.
 */
export function planMorph(sources, targets) {
  const usable = (polygons) => polygons.map((parts, source) => mainRings(parts)
    .filter((item) => item.area > 0).map((item) => ({ source, part: item.index, ring: item.ring, area: item.area })))
    .filter((rings) => rings.length);
  const before = usable(sources);
  const after = usable(targets);
  if (!before.length || !after.length) return [];

  return morphGroups(before, after).map((group) => {
    let from = group.before.flat();
    let to = group.after.flat();

    if (from.length > 1 && to.length > 1) {
      // the largest part is the first one (mainRings)
      if (group.after.length === 1) to = to.slice(0, 1);
      if (group.before.length === 1) from = from.slice(0, 1);
    }

    return { from: from.map(({ source, part, ring }) => ({ source, part, ring })), to: to.map((item) => item.ring) };
  });
}

/** @private At most `count` points of a ring, evenly taken. */
function thinRing(ring, count) {
  if (ring.length <= count) return ring;
  return Array.from({ length: count }, (_, index) => ring[Math.floor((index * ring.length) / count)]);
}

/**
 * The moving shapes of one change of a morph.
 *
 * @param {object} flubber The library (`interpolate`, `separate`, `combine`).
 * @param {{from: Array<object>, to: Array<Array>}} plan One of planMorph
 * @returns {Array<{source: number, at: (t: number) => Array}>} One per ring; `source`: the polygon that draws it.
 */
export function morphShapes(flubber, { from, to }) {
  // a segment length in degrees: about 1/50 of the largest shape
  const size = Math.max(...[...from.map((item) => item.ring), ...to].map((ring) => {
    const range = (axis) => {
      const values = ring.map((point) => point[axis]);
      return values.reduce((a, b) => Math.max(a, b)) - values.reduce((a, b) => Math.min(a, b));
    };
    return Math.max(range(0), range(1));
  }));
  const options = { string: false, maxSegmentLength: size / 50 || 0.01 };

  try {
    if (to.length > 1) {
      return flubber.separate(thinRing(from[0].ring, MAX_CUT_POINTS), to, options).map((at) => ({ source: from[0].source, at }));
    }
    if (from.length > 1) {
      return flubber.combine(from.map((item) => item.ring), thinRing(to[0], MAX_CUT_POINTS), options)
        .map((at, index) => ({ source: from[index].source, at }));
    }
  } catch (error) {
    // a shape that can not be cut (e.g. it crosses itself): each ring changes as a whole
    console.warn('Morph: the polygon can not be split', error);
  }

  return from.flatMap((item) => to.map((ring) => ({ source: item.source, at: flubber.interpolate(item.ring, ring, options) })));
}
