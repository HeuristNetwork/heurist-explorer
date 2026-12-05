import test from 'node:test';
import assert from 'node:assert/strict';
import { largestOuterRing, largestPartIndex, polygonParts, ringArea } from '../../src/engine/leaflet/polygonParts.js';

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

test('largestOuterRing of GeoJSON geometries', () => {
  assert.deepEqual(largestOuterRing({ type: 'Polygon', coordinates: [square(0, 0, 1)] }), square(0, 0, 1));
  assert.deepEqual(largestOuterRing({
    type: 'MultiPolygon', coordinates: [[square(10, -30, 1)], [square(0, 40, 20)]]
  }), square(0, 40, 20));
  assert.equal(largestOuterRing({ type: 'Point', coordinates: [0, 0] }), null);
  assert.equal(largestOuterRing(null), null);
});
