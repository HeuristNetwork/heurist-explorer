/**
 * Story map place patterns and animation (plan 27q4): lines by pattern, arcs, arrow heads, a point along a line, presets
 * and the scopes that start hidden, element features, and the binding running the steps over a Map API.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  combinedThematicSymbology, animationSteps, arrowPoints, connectGeometry, curvePoints, elementMapSettings, hiddenScopes, normalizeAnimation, normalizeConnect,
  pointAlong
} from '../src/widgets/storymap/storyMapPatterns.js';
import { elementFeatures } from '../src/widgets/storymap/storyMapModel.js';
import { StoryMapBinding } from '../src/widgets/storymap/storyMapBinding.js';

const A = [0, 0];
const B = [10, 0];
const C = [10, 10];
const D = [0, 10];

test('connect: older booleans, unknown values', () => {
  assert.equal(normalizeConnect({ connect: 'arc' }), 'arc');
  assert.equal(normalizeConnect({ connect: true }), 'auto');
  assert.equal(normalizeConnect({}, true), 'auto', 'map.places.connect: true');
  assert.equal(normalizeConnect({ connect: 'zigzag' }), 'none');
});

test('lines by pattern: path, star, pairs, auto, change', () => {
  assert.deepEqual(connectGeometry('path', [A], [B], [C]), { type: 'LineString', coordinates: [A, B, C] });
  assert.equal(connectGeometry('none', [A], [], [B]), null);
  assert.deepEqual(connectGeometry('star', [A], [], [B, C, D]).coordinates, [[A, B], [A, C], [A, D]], 'from the single begin');
  assert.deepEqual(connectGeometry('star', [B, C], [], [A]).coordinates, [[B, A], [C, A]], 'to the single end');
  assert.deepEqual(connectGeometry('pairs', [A, B], [], [D, C]).coordinates, [[A, D], [B, C]]);
  assert.deepEqual(connectGeometry('auto', [A], [], [B, C]).coordinates, [[A, B], [A, C]], 'auto: one begin, two ends = star');
  assert.equal(connectGeometry('change', [A], [], [B], { beginPolygons: true, endPolygons: true }), null, 'polygons morph: no line');
  assert.deepEqual(connectGeometry('change', [A], [], [B]).coordinates, [A, B], 'without polygons: a path');
  assert.equal(connectGeometry('path', [A], [], []), null, 'one place: no line');
});

test('arc: a light curve through every place, to the left of the way', () => {
  const curve = curvePoints(A, B, 4);
  assert.equal(curve.length, 5);
  assert.deepEqual(curve[0], A);
  assert.deepEqual(curve[4], B);
  assert.ok(curve[2][1] > 0, 'bends to the left of A → B');
  const arc = connectGeometry('arc', [A], [B], [C]);
  assert.equal(arc.type, 'LineString');
  assert.deepEqual(arc.coordinates[0], A);
  assert.deepEqual(arc.coordinates.at(-1), C);
  assert.equal(arc.coordinates.length, 49, 'two segments of 24 steps, the middle point once');
});

test('arrows at the line ends with the bearing of the last segment; a point along a line', () => {
  assert.deepEqual(arrowPoints({ type: 'LineString', coordinates: [A, B] }), [{ coordinates: B, bearing: 90 }], 'east');
  assert.deepEqual(arrowPoints({ type: 'LineString', coordinates: [B, C] })[0].bearing, 0, 'north');
  assert.deepEqual(arrowPoints({ type: 'LineString', coordinates: [C, B] })[0].bearing, 180, 'south');
  assert.deepEqual(arrowPoints({ type: 'LineString', coordinates: [B, A] })[0].bearing, 270, 'west');
  assert.equal(arrowPoints({ type: 'MultiLineString', coordinates: [[A, B], [A, C]] }).length, 2);
  assert.deepEqual(arrowPoints(null), []);
  assert.deepEqual(pointAlong([A, B, C], 0.5), [10, 0]);
  assert.deepEqual(pointAlong([A, B, C], 0.25), [5, 0]);
  assert.deepEqual(pointAlong([A, B, C], 2), C);
});

test('animation: presets, own steps, scopes that start hidden', () => {
  assert.deepEqual(normalizeAnimation(null), { preset: 'fly' });
  assert.deepEqual(normalizeAnimation({ preset: 'spin' }), { preset: 'fly' });
  assert.deepEqual(normalizeAnimation({ preset: 'custom', steps: [{ action: 'fade_in', scope: 'end', duration: 5 }, { action: 'jump' }] }),
    { preset: 'custom', steps: [{ action: 'fade_in', scope: 'end', duration: 5 }] });
  assert.deepEqual(animationSteps({ preset: 'none' }), [{ action: 'fly', duration: 0 }]);
  assert.deepEqual([...hiddenScopes(animationSteps({ preset: 'draw_path' }))].sort(), ['begin', 'end', 'line', 'transition']);
  assert.deepEqual([...hiddenScopes(animationSteps({ preset: 'follow_path' }))].sort(), ['begin', 'end'], 'the line stays: a marker follows it');
  assert.deepEqual([...hiddenScopes(animationSteps({ preset: 'morph' }))], ['end'], 'the end polygon appears after the morph');
  assert.equal(hiddenScopes(animationSteps({ preset: 'fly' })).size, 0);
});

test('element features: the line of the pattern with arrow heads; change without a line', () => {
  const point = (coordinates) => ({ type: 'Point', coordinates });
  const element = { id: 5, places: { begin: [point(A)], transition: [point(B)], end: [point(C)] } };
  const roles = (features) => features.map((feature) => feature.properties.role);
  assert.deepEqual(roles(elementFeatures(element, { connect: 'path' })), ['begin', 'transition', 'end', 'line', 'arrow']);
  assert.deepEqual(roles(elementFeatures(element, { connect: 'star' })), ['begin', 'transition', 'end', 'line'], 'no arrows on a star');
  assert.deepEqual(roles(elementFeatures(element, { connect: true })), ['begin', 'transition', 'end', 'line'], 'older true = auto');
  const square = (x) => ({ type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] });
  const change = { id: 6, places: { begin: [square(0)], transition: [], end: [square(5)] } };
  assert.deepEqual(roles(elementFeatures(change, { connect: 'change' })), ['begin', 'end']);
});

test('binding: one layer per role, hidden scopes, the steps in order by animateLayer, morph to the end polygon', async () => {
  const calls = [];
  let serial = 0;
  const api = {
    getActiveMapDocument: () => ({ id: 'dyn' }),
    addLayer: async (definition) => {
      const id = `l${++serial}`;
      calls.push(['add', id, definition.source.data.features.map((feature) => feature.properties.role).join('+')]);
      return { id };
    },
    removeLayer: async (id) => { calls.push(['remove', id]); },
    flyTo: async () => { calls.push(['fly']); },
    animateLayer: async (id, step) => { calls.push([step.action, id, step.target ? 'target' : '']); return true; }
  };
  const feature = (role, geometry) => ({ type: 'Feature', geometry, properties: { role } });
  const features = [
    feature('begin', { type: 'Point', coordinates: A }),
    feature('end', { type: 'Point', coordinates: C }),
    feature('line', { type: 'LineString', coordinates: [A, C] }),
    { ...feature('arrow', { type: 'Point', coordinates: C }), properties: { role: 'arrow', bearing: 0 } }
  ];
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { duration: 0, animation: { preset: 'draw_path' } } } });
  await binding.showElement(features);
  assert.deepEqual(calls.filter((call) => call[0] === 'add').map((call) => call[2]), ['line', 'arrow', 'begin', 'end']);
  const [line, arrow, begin, end] = ['l1', 'l2', 'l3', 'l4'];
  assert.deepEqual(calls.filter((call) => call[0] === 'hide').map((call) => call[1]).sort(), [line, arrow, begin, end].sort());
  assert.deepEqual(calls.filter((call) => !['add', 'hide'].includes(call[0])).map((call) => call.slice(0, 2)),
    [['fly'], ['fade_in', begin], ['draw_line', line], ['draw_line', arrow], ['fade_in', end]]);

  calls.length = 0;
  const square = (x) => ({ type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] });
  binding.map = { duration: 0, animation: { preset: 'morph' } };
  await binding.showElement([feature('begin', square(20)), feature('end', square(30))]);
  const steps = calls.filter((call) => !['add', 'remove'].includes(call[0]));
  assert.deepEqual(steps.map((call) => call[0]), ['hide', 'fly', 'morph', 'show', 'hide'], 'end hidden, morph, end shown, begin hidden');
  assert.equal(steps[2][2], 'target', 'the morph gets the end polygon');
});

test('element override (field Animation and Styles, 27q4 §10): text or JSON; unknown and legacy values give nothing', () => {
  assert.deepEqual(elementMapSettings('connect: arc\nanimation: draw_path'),{ connect: 'arc', animation: { preset: 'draw_path' } });
  assert.deepEqual(elementMapSettings('connect=pairs; animation=none'), { connect: 'pairs', animation: { preset: 'none' } });
  assert.deepEqual(elementMapSettings(['{"connect":"change","animation":"morph"}']), { connect: 'change', animation: { preset: 'morph' } });
  assert.deepEqual(elementMapSettings('{"animation":{"preset":"custom","steps":[{"action":"fade_in"}]}}'),
    { animation: { preset: 'custom', steps: [{ action: 'fade_in' }] } });
  assert.deepEqual(elementMapSettings('animation: spin, connect: zigzag'), {});
  assert.deepEqual(elementMapSettings('[{"scope":"all","action":"fade_in"}]'), {}, 'legacy story map actions');
  assert.deepEqual(elementMapSettings(null), {});
});

test('binding: the animation of the element replaces the one of the story map', async () => {
  const actions = [];
  const api = {
    getActiveMapDocument: () => ({ id: 'dyn' }),
    addLayer: async () => ({ id: 'l' + actions.length }),
    removeLayer: async () => {},
    flyTo: async () => { actions.push('fly'); },
    animateLayer: async (id, step) => { actions.push(step.action); return true; }
  };
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { duration: 0, animation: { preset: 'fly' } } } });
  const point = { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: { role: 'begin' } };
  await binding.showElement([point], { animation: { preset: 'fly_fade' } });
  assert.deepEqual(actions, ['hide', 'fly', 'fade_in']);
});

test('role symbology: all thematic maps in force as one active map (dash by movement, colour by nation)', async () => {
  const symbol = { color: '#ff0000' };
  assert.equal(combinedThematicSymbology(null), null);
  assert.deepEqual(combinedThematicSymbology({ symbol }), { symbol });
  const dash = { title: 'Movement', fields: [{ code: '1414-2', ranges: [{ value: 'raid', symbol: { dashArray: '4,4' } }] }] };
  const colour = { title: 'Nation', symbol: { weight: 4 }, fields: [{ code: '1414-3', ranges: [{ value: '7', symbol: { color: '#0000ff' } }] }] };
  const combined = combinedThematicSymbology({ symbol, thematic: [dash, colour] });
  assert.equal(combined.thematic.length, 1);
  assert.deepEqual(combined.thematic[0].fields.map((field) => field.code), ['1414-2', '1414-3']);
  assert.equal(combined.thematic[0].active, true);
  assert.equal(combined.thematic[0].title, 'Movement + Nation');
  assert.deepEqual(combined.thematic[0].symbol, { weight: 4 });
  assert.equal(combinedThematicSymbology({ thematic: { title: 'C', fields: [] } }).thematic[0].active, true);

  // the binding gives the layer of the role the active thematic map
  const styles = [];
  const api = { addLayer: async (definition) => { styles.push(definition.style); return { id: `l${styles.length}` }; }, removeLayer: async () => {} };
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { duration: 0, symbology: { begin: { symbol, thematic: [{ title: 'A', fields: [] }] } } } } });
  await binding.showElement([{ type: 'Feature', geometry: { type: 'Point', coordinates: A }, properties: { role: 'begin', rec_ID: 5 } }]);
  assert.equal(styles[0].thematic[0].active, true);
});

test('binding: the roles that appear later are added hidden (no flash before the animation); without animateLayer all shown', async () => {
  const added = [];
  const api = (animated) => ({
    getActiveMapDocument: () => ({ id: 'dyn' }),
    addLayer: async (definition) => {
      added.push([definition.source.data.features[0].properties.role, definition.options?.startHidden === true]);
      return { id: `l${added.length}` };
    },
    removeLayer: async () => {},
    flyTo: async () => {},
    ...(animated ? { animateLayer: async () => true } : {})
  });
  const feature = (role, geometry) => ({ type: 'Feature', geometry, properties: { role } });
  const features = [feature('begin', { type: 'Point', coordinates: A }), feature('end', { type: 'Point', coordinates: C }),
    feature('line', { type: 'LineString', coordinates: [A, C] })];
  // draw the path: begin, line and end appear one after another
  await new StoryMapBinding({ getMap: () => api(true), settings: { map: { duration: 0, animation: { preset: 'draw_path' } } } }).showElement(features);
  assert.deepEqual(added, [['line', true], ['begin', true], ['end', true]]);
  // only the flight: everything at once
  added.length = 0;
  await new StoryMapBinding({ getMap: () => api(true), settings: { map: { duration: 0, animation: { preset: 'fly' } } } }).showElement(features);
  assert.deepEqual(added, [['line', false], ['begin', false], ['end', false]]);
  // a map that can not animate: nothing hidden
  added.length = 0;
  await new StoryMapBinding({ getMap: () => api(false), settings: { map: { duration: 0, animation: { preset: 'draw_path' } } } }).showElement(features);
  assert.deepEqual(added, [['line', false], ['begin', false], ['end', false]]);
});
