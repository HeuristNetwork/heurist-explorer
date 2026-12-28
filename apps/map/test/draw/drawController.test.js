import test from 'node:test';
import assert from 'node:assert/strict';
import { DrawGeometryService, singleParts } from '../../src/draw/DrawGeometryService.js';
import { DrawController } from '../../src/draw/DrawController.js';

test('draw geometry service accepts legacy-prefixed WKT and preserves the caller contract', () => {
  const service = new DrawGeometryService();
  const geometry = service.parse('pl POLYGON ((0 0, 2 0, 2 2, 0 0))');
  const result = service.serialize(geometry);
  assert.equal(result.type, 'pl');
  assert.match(result.wkt, /^POLYGON/);
});

const feature = (geometry) => ({ type: 'Feature', properties: {}, geometry });
const square = (x) => [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 0]]];

test('several shapes of one type serialize as legacy multi geometry, mixed types as a collection', () => {
  const service = new DrawGeometryService();
  const points = service.serialize({ type: 'FeatureCollection', features: [
    feature({ type: 'Point', coordinates: [1, 2] }), feature({ type: 'Point', coordinates: [3, 4] })
  ] });
  assert.equal(points.type, 'm');
  assert.match(points.wkt, /^MULTIPOINT/);
  const polygons = service.serialize({ type: 'FeatureCollection', features: [
    feature({ type: 'Polygon', coordinates: square(0) }), feature({ type: 'Polygon', coordinates: square(5) })
  ] });
  assert.match(polygons.wkt, /^MULTIPOLYGON/);
  const mixed = service.serialize({ type: 'FeatureCollection', features: [
    feature({ type: 'Point', coordinates: [1, 2] }), feature({ type: 'Polygon', coordinates: square(0) }),
    feature({ type: 'Polygon', coordinates: square(5) })
  ] });
  assert.match(mixed.wkt, /^GEOMETRYCOLLECTION\s*\(\s*POINT.*MULTIPOLYGON/);
});

test('multi geometries load as single editable parts and save back as they were (record 13701)', () => {
  const service = new DrawGeometryService();
  const stored = 'MULTIPOLYGON (((0 0, 1 0, 1 1, 0 0)), ((5 0, 6 0, 6 1, 5 0)), ((9 0, 10 0, 10 1, 9 0)))';
  const parts = singleParts(service.parse(stored));
  assert.equal(parts.length, 3);
  assert.ok(parts.every((part) => part.geometry.type === 'Polygon'));
  const saved = service.serialize({ type: 'FeatureCollection', features: parts });
  assert.match(saved.wkt, /^MULTIPOLYGON/);
  assert.deepEqual(singleParts(service.parse(saved.wkt)).map((part) => part.geometry.coordinates), parts.map((part) => part.geometry.coordinates));
  const collection = { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [1, 2] }, { type: 'MultiLineString', coordinates: [[[0, 0], [1, 1]], [[2, 2], [3, 3]]] }] };
  assert.deepEqual(singleParts(collection).map((part) => part.geometry.type), ['Point', 'LineString', 'LineString']);
});

test('WKT written on several lines is accepted (Add Geometry)', () => {
  const service = new DrawGeometryService();
  const line = service.parse(`LINESTRING (
  30.517 50.458,
  35.046 48.464,
  35.125 48.080,
  35.073 47.836,
  32.620 46.620,
  31.409 46.601,
  30.476 46.077,
  29.680 45.160,
  27.734 42.659,
  28.978 41.009
)`);
  assert.equal(line.type, 'LineString');
  assert.equal(line.coordinates.length, 10);
  assert.deepEqual(line.coordinates[0], [30.517, 50.458]);
  assert.deepEqual(line.coordinates[9], [28.978, 41.009]);
  assert.deepEqual(service.parse('POINT (\r\n 1 \t 2\r\n)'), { type: 'Point', coordinates: [1, 2] });
  assert.deepEqual(service.parse('POLYGON (\n (\n 0 0,\n 2 0,\n 2 2,\n 0 0\n )\n)').coordinates, [[[0, 0], [2, 0], [2, 2], [0, 0]]]);
  const collection = service.parse('GEOMETRYCOLLECTION (\n POINT (\n 1 2\n ),\n LINESTRING (\n 0 0,\n 1 1\n )\n)');
  assert.deepEqual(collection.geometries.map((geometry) => geometry.type), ['Point', 'LineString']);
  assert.throws(() => service.parse('LINESTRING (abc)'), /not valid WKT/);
});

test('rectangle mode converts two simple coordinate pairs into a polygon', () => {
  const service = new DrawGeometryService();
  const geometry = service.parse('10,20 30,40', { mode: 'rectangle' });
  assert.equal(geometry.type, 'Polygon');
  assert.deepEqual(geometry.coordinates[0][0], [10, 20]);
  assert.deepEqual(geometry.coordinates[0][2], [30, 40]);
});

test('draw controller normalizes legacy modes, loads initial WKT and returns the drawing', async () => {
  let drawing = null;
  const engine = {
    async beginDrawing(options) { this.options = options; },
    async setDrawingGeoJson(value) { drawing = value; },
    getDrawingGeoJson() { return drawing; },
    async zoomToDrawing() { return true; },
    async clearDrawing() { drawing = null; },
    async endDrawing() {}
  };
  const controller = new DrawController({ mapEngine: engine });
  const result = await controller.begin({ tool_option: 'rectangle', wkt: 'p POINT (10 20)' });
  assert.equal(engine.options.mode, 'rectangle');
  assert.equal(engine.options.allowMultiple, false);
  assert.equal(result.type, 'p');
  assert.equal(result.wkt, 'POINT (10 20)');
  await controller.clear();
  assert.equal(controller.get(), null);
});

test('draw controller options of the story places editor (plan 27q5): host actions, vertex edit after each load', async () => {
  let drawing = null;
  let edits = 0;
  const engine = {
    async beginDrawing(options) { this.options = options; },
    async setDrawingGeoJson(value) { drawing = value; },
    getDrawingGeoJson() { return drawing; },
    async startDrawingEdit() { edits++; return true; },
    async zoomToDrawing() { return true; },
    async clearDrawing() { drawing = null; },
    async endDrawing() {}
  };
  const controller = new DrawController({ mapEngine: engine });
  await controller.begin({ mode: 'full', hostActions: true, editOnLoad: true });
  assert.equal(engine.options.hostActions, true);
  assert.equal(edits, 0);
  await controller.set('POINT (10 20)', { zoom: false });
  await controller.set('POINT (11 21)', { zoom: false });
  assert.equal(edits, 2);
  // without the option: no edit mode for a full drawing
  const plain = new DrawController({ mapEngine: engine });
  await plain.begin({ mode: 'full', wkt: 'POINT (1 2)' });
  assert.equal(edits, 2);
  assert.equal(engine.options.hostActions, false);
});
