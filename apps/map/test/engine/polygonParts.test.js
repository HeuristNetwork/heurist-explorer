import test from 'node:test';
import assert from 'node:assert/strict';
import flubber from 'flubber';
import { largestPartIndex, morphShapes, planMorph, polygonParts, ringArea } from '../../src/engine/leaflet/polygonParts.js';

const square = (x, y, size) => [[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]];

test('ringArea of a square', () => {
  assert.equal(ringArea(square(0, 0, 2)), 4);
  assert.equal(ringArea([[0, 0], [1, 1]]), 0);
});

test('polygonParts accepts a ring, a polygon and a multi-polygon', () => {
  const ring = square(0, 0, 1);
  assert.deepEqual(polygonParts(ring), [[ring]]);
  assert.deepEqual(polygonParts([ring, square(0.2, 0.2, 0.1)]), [[ring, square(0.2, 0.2, 0.1)]]);
  assert.deepEqual(polygonParts([[ring], [square(5, 5, 3)]]), [[ring], [square(5, 5, 3)]]);
  assert.deepEqual(polygonParts([]), []);
});

test('polygonParts with Leaflet-like LatLng objects', () => {
  const latlng = (lat, lng) => ({ lat, lng });
  const ring = [latlng(0, 0), latlng(0, 1), latlng(1, 1)];
  assert.equal(polygonParts([ring]).length, 1);
  assert.equal(polygonParts([[ring], [ring]]).length, 2);
});

test('the largest part is taken, not the first one (morph of a multi-polygon, plan 41 §12)', () => {
  // the first part is small (an island), the second is the main territory
  const parts = [[square(10, -30, 1)], [square(0, 40, 20)], [square(30, 40, 3)]];
  assert.equal(largestPartIndex(parts), 1);
  const latlngParts = parts.map((part) => part.map((ring) => ring.map(([lng, lat]) => ({ lng, lat }))));
  assert.equal(largestPartIndex(latlngParts, (point) => [point.lng, point.lat]), 1);
  assert.equal(largestPartIndex([]), -1);
});

test('planMorph: split, merge, several in pairs; small parts stay out (27q4 §27)', () => {
  const one = (x, size = 4) => [[square(x, 0, size)]];
  const plan = (sources, targets) => {
    return planMorph(sources, targets)
      .flatMap(({ from, to }) => [from.map((item) => `${item.source}.${item.part}`), to.map((ring) => ring[0][0])]);
  };
  assert.deepEqual(plan([one(0)], [one(10)]), [['0.0'], [10]]);
  assert.deepEqual(plan([one(0)], [one(10), one(20)]), [['0.0'], [10, 20]], 'split');
  assert.deepEqual(plan([one(0), one(5)], [one(10)]), [['0.0', '1.0'], [10]], 'merge');
  assert.deepEqual(plan([one(0), one(5)], [one(10), one(20, 6)]), [['0.0'], [10], ['1.0'], [20]], 'pairs');
  assert.deepEqual(plan([one(0), one(5)], [one(10, 9), one(20, 2), one(30, 6), one(40, 3)]), [['0.0'], [10], ['1.0'], [30]],
    'more ends: the last begin into the largest of those left');
  assert.deepEqual(plan([one(0), one(5), one(8)], [one(10), one(20)]), [['0.0'], [10], ['1.0', '2.0'], [20]],
    'more begins: those left merge into the last end');
  const islands = [[square(0, 0, 1)], [square(5, 0, 10)], [square(20, 0, 8)]];
  assert.deepEqual(plan([islands], [one(40)]), [['0.1', '0.2'], [40]], 'the large parts merge, the island not');
  assert.deepEqual(plan([one(40)], [islands]), [['0.0'], [5, 20]]);
  assert.deepEqual(plan([islands], [islands]), [['0.1'], [5]], 'one multi-polygon into another: the largest parts');
  assert.deepEqual(plan([islands], [one(40), one(50)]), [['0.1'], [40, 50]]);
  assert.deepEqual(plan([one(40), one(50)], [islands]), [['0.0', '1.0'], [5]]);
  assert.deepEqual(planMorph([], [one(1)]), []);
  assert.deepEqual(planMorph([one(1)], []), []);
});

test('morphShapes: the pieces start as the whole shape and end as the targets; merge the other way (27q4 §27)', () => {
  const area = (shapes, t) => shapes.reduce((sum, shape) => sum + ringArea(shape.at(t)), 0);
  const near = (value, expected) => assert.ok(Math.abs(value - expected) < 0.01, `${value}, expected ${expected}`);
  const big = [[square(0, 0, 4)]];
  const small = [[[square(10, 0, 1)]], [[square(20, 0, 2)]], [[square(30, 0, 3)]]];
  const split = morphShapes(flubber, planMorph([big], small)[0]);
  assert.deepEqual(split.map((shape) => shape.source), [0, 0, 0]);
  near(area(split, 0), 16);
  near(area(split, 1), 14);
  const merge = morphShapes(flubber, planMorph(small, [big])[0]);
  assert.deepEqual(merge.map((shape) => shape.source), [0, 1, 2]);
  merge.forEach((shape, index) => near(ringArea(shape.at(0)), (index + 1) ** 2));
  near(area(merge, 1), 16);
  // a large polygon is cut fast enough
  const circle = Array.from({ length: 5000 }, (_, index) => [Math.cos(index * Math.PI / 2500), Math.sin(index * Math.PI / 2500)]);
  const start = Date.now();
  near(area(morphShapes(flubber, planMorph([[[circle]]], small)[0]), 1), 14);
  assert.ok(Date.now() - start < 3000);
});
