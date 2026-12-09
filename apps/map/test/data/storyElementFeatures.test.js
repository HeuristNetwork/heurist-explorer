import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFeatureSymbologies, expandStoryFeatures, featureStyleThematicCodes, hasStoryFeatures } from '../../src/data/storyElementFeatures.js';
import { getAllThematicFieldCodes } from '../../src/thematic/thematicAttributes.js';
import { resolveFeatureSymbol } from '../../src/thematic/thematicSymbolResolver.js';
import { normalizeLayerStyle } from '../../src/utils/normalizeLayerStyle.js';

const point = (x, y) => ({ type: 'Point', coordinates: [x, y] });
const element = (id, settings = null) => ({
  type: 'Feature', id: String(id), geometry: { type: 'GeometryCollection', geometries: [point(0, 0), point(10, 5)] },
  properties: { rec_ID: String(id), rec_RecTypeID: '100', rec_Title: `Element ${id}`, when: [['0850', '0850']],
    story: { begin: [point(0, 0)], transition: [], end: [point(10, 5)], settings } }
});
const collection = (...features) => ({ type: 'FeatureCollection', features, meta: { totalRecords: features.length } });
const roles = (geoJson) => geoJson.features.map((feature) => feature.properties.role);

test('a collection without story elements is returned as it is', () => {
  const plain = collection({ type: 'Feature', id: '1', geometry: point(1, 1), properties: { rec_ID: '1' } });
  assert.equal(hasStoryFeatures(plain), false);
  assert.equal(expandStoryFeatures(plain), plain);
});

test('without settings: the places only, with the properties of the element', () => {
  const result = expandStoryFeatures(collection(element(5)));
  assert.deepEqual(roles(result), ['begin', 'end']);
  for (const feature of result.features) {
    assert.equal(feature.properties.rec_ID, '5');
    assert.deepEqual(feature.properties.when, [['0850', '0850']]);
    assert.equal(feature.properties.story, undefined);
    assert.equal(feature.properties._style, undefined);
  }
  assert.equal(new Set(result.features.map((feature) => feature.id)).size, 2);
  assert.deepEqual(result.meta, { totalRecords: 1 });
});

test('the own text of 2-1090 gives the line and its arrows', () => {
  const result = expandStoryFeatures(collection(element(6, 'connect: arc; animation: draw_path')));
  assert.deepEqual(roles(result).filter((role) => role !== 'arrow'), ['begin', 'end', 'line']);
  assert.ok(roles(result).includes('arrow'));
  const line = result.features.find((feature) => feature.properties.role === 'line');
  assert.equal(line.geometry.type, 'LineString');
  // an arc: more points than the straight segment
  assert.ok(line.geometry.coordinates.length > 2);
  const arrow = result.features.find((feature) => feature.properties.role === 'arrow');
  assert.equal(typeof arrow.properties.iconRotate, 'number');
  assert.ok(arrow.properties._style, 'arrows get the arrow icon style');
});

test('a polyline transition place: the line follows it (27q4 §16)', () => {
  const feature = element(12, 'connect: path');
  feature.properties.story.transition = [{ type: 'LineString', coordinates: [[2, 0], [4, 3], [6, 0]] }];
  const result = expandStoryFeatures(collection(feature));
  assert.deepEqual(roles(result).filter((role) => role !== 'arrow'), ['begin', 'transition', 'end', 'line']);
  const line = result.features.find((item) => item.properties.role === 'line');
  assert.deepEqual(line.geometry.coordinates, [[0, 0], [2, 0], [4, 3], [6, 0], [10, 5]]);
});

test('the layer settings are the default, the element settings win', () => {
  const layer = JSON.stringify({ connect: 'path', symbology: { line: { color: '#0000ff' }, end: { color: '#00ff00' } } });
  const result = expandStoryFeatures(collection(element(7), element(8, JSON.stringify({ connect: 'none', symbology: { end: { color: '#ff0000' } } }))),
    { storyStyles: layer, symbol: normalizeLayerStyle({ color: '#333333' }).symbol });
  const of = (id, role) => result.features.find((feature) => feature.properties.rec_ID === id && feature.properties.role === role);
  assert.ok(of('7', 'line'), 'the layer connects the places');
  assert.equal(of('8', 'line'), undefined, 'the element has no line');
  assert.equal(resolveFeatureSymbol(of('7', 'line'), {}).color, '#0000ff');
  assert.equal(resolveFeatureSymbol(of('7', 'end'), {}).color, '#00ff00');
  assert.equal(resolveFeatureSymbol(of('8', 'end'), {}).color, '#ff0000');
  // no symbology of the role: the layer style
  assert.equal(of('7', 'begin').properties._style, undefined);
  // one style object for the same symbology
  const twice = expandStoryFeatures(collection(element(10), element(11)), { storyStyles: layer });
  const ends = twice.features.filter((feature) => feature.properties.role === 'end');
  assert.equal(ends[0].properties._style, ends[1].properties._style);
});

test('a role symbology with a thematic map: its codes are loaded and its ranges apply', () => {
  const symbology = {
    symbol: { color: '#999999' },
    thematic: [{ title: 'Movement', active: true, fields: [{ code: '100:1196', ranges: [{ value: '10812', symbol: { color: '#aa0000' } }] }] }]
  };
  const result = expandStoryFeatures(collection(element(9, JSON.stringify({ symbology: { begin: symbology } }))));
  assert.deepEqual(featureStyleThematicCodes(result, getAllThematicFieldCodes), ['100:1196']);
  const begin = result.features.find((feature) => feature.properties.role === 'begin');
  assert.equal(resolveFeatureSymbol(begin, {}).color, '#999999');
  begin.properties.thematic = { '100:1196': ['10812'] };
  assert.equal(resolveFeatureSymbol(begin, {}).color, '#aa0000');
});

test('a role symbology with two thematic maps, none active: both apply (dash by movement, colour by nation)', () => {
  const symbology = {
    symbol: { color: '#999999' },
    thematic: [
      { title: 'Movement', fields: [{ code: '100:1196', ranges: [{ value: 'raid', symbol: { dashArray: '4,4' } }] }] },
      { title: 'Nation', fields: [{ code: '100:1197', ranges: [{ value: '7', symbol: { color: '#0000ff' } }] }] }
    ]
  };
  const result = expandStoryFeatures(collection(element(9, JSON.stringify({ symbology: { begin: symbology } }))));
  assert.deepEqual(featureStyleThematicCodes(result, getAllThematicFieldCodes), ['100:1196', '100:1197']);
  const begin = result.features.find((feature) => feature.properties.role === 'begin');
  begin.properties.thematic = { '100:1196': ['raid'], '100:1197': ['7'] };
  const resolved = resolveFeatureSymbol(begin, {});
  assert.equal(resolved.dashArray, '4,4');
  assert.equal(resolved.color, '#0000ff');
  begin.properties.thematic = { '100:1196': ['migration'] };
  assert.equal(resolveFeatureSymbol(begin, {}).color, '#999999', 'no range: the role symbol');
});

test('the arrows have the colour of the line: its own, its thematic colours (not its dashes), else the layer colour', () => {
  const thematic = [
    { title: 'Movement', fields: [{ code: '100:1196', ranges: [{ value: 'raid', symbol: { dashArray: '4,4', weight: 5 } }] }] },
    { title: 'Nation', fields: [{ code: '100:1197', ranges: [{ value: '7', symbol: { color: '#0000ff' } }] }] }
  ];
  const settings = (line) => JSON.stringify({ connect: 'path', symbology: { line } });
  const arrowOf = (result) => result.features.find((feature) => feature.properties.role === 'arrow');
  // thematic colour by nation, no dashes on the icon
  const themed = arrowOf(expandStoryFeatures(collection(element(9, settings({ symbol: { color: '#00aa00' }, thematic })))));
  themed.properties.thematic = { '100:1196': ['raid'], '100:1197': ['7'] };
  const resolved = resolveFeatureSymbol(themed, {});
  assert.equal(resolved.iconType, 'iconfont');
  assert.equal(resolved.color, '#0000ff');
  assert.ok(!resolved.dashArray, 'no dashes on the icon');
  themed.properties.thematic = { '100:1197': ['3'] };
  assert.equal(resolveFeatureSymbol(themed, {}).color, '#00aa00', 'no range: the line colour');
  // only thematic maps, no own colour: the colour the map gives the line (the layer symbol), as the line
  const plain = expandStoryFeatures(collection(element(9, settings({ thematic }))), { symbol: { color: '#123456' } });
  const line = plain.features.find((feature) => feature.properties.role === 'line');
  assert.equal(resolveFeatureSymbol(arrowOf(plain), {}).color, resolveFeatureSymbol(line, {}).color);
  assert.equal(resolveFeatureSymbol(arrowOf(plain), {}).color, '#123456');
});

test('inline features with _symbology get their normalised _style (story map: kept places, 27q4 §15)', () => {
  const RED = { color: '#ff0000' };
  const collection = { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: point(0, 0), properties: { rec_ID: 1, role: 'begin', _symbology: RED } },
    { type: 'Feature', geometry: point(1, 1), properties: { rec_ID: 2, role: 'begin', _symbology: { ...RED } } },
    { type: 'Feature', geometry: point(2, 2), properties: { rec_ID: 3 } }
  ] };
  const result = applyFeatureSymbologies(collection, { color: '#123456' });
  const [first, second, third] = result.features;
  assert.equal(first.properties._symbology, undefined);
  assert.equal(resolveFeatureSymbol(first, {}).color, '#ff0000');
  assert.equal(first.properties._style, second.properties._style, 'one style object per symbology');
  assert.equal(third, collection.features[2], 'a feature without one stays');
  const plain = { type: 'FeatureCollection', features: [collection.features[2]] };
  assert.equal(applyFeatureSymbologies(plain), plain);
});
