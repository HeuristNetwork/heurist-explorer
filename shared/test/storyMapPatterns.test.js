/**
 * Story map place patterns and animation (plan 27q4): lines by pattern, arcs, arrow heads, a point along a line, presets
 * and the scopes that start hidden, element features, and the binding running the steps over a Map API.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  combinedThematicSymbology, animationSteps, elementSteps, arrowPoints, connectGeometry, connectLines, connectValue, curvePoints, elementMapSettings, finalLines,
  hiddenScopes, normalizeAnimation, normalizeConnect, pointAlong
} from '../src/widgets/storymap/storyMapPatterns.js';
import { elementFeatures } from '../src/widgets/storymap/storyMapModel.js';
import { StoryMapBinding } from '../src/widgets/storymap/storyMapBinding.js';

const A = [0, 0];
const B = [10, 0];
const C = [10, 10];
const D = [0, 10];

test('connect: older booleans and patterns, unknown values', () => {
  assert.equal(normalizeConnect({ connect: 'arc' }), 'arc');
  assert.equal(normalizeConnect({ connect: 'arc_noarrow' }), 'arc_noarrow');
  assert.equal(normalizeConnect({ connect: true }), 'path');
  assert.equal(normalizeConnect({}, true), 'path', 'map.places.connect: true');
  assert.equal(normalizeConnect({ connect: 'zigzag' }), 'none');
  for (const older of ['auto', 'star', 'pairs']) assert.equal(connectValue(older), 'path', older);
  assert.equal(connectValue('change'), 'none');
  assert.equal(connectValue(false), 'none');
});

test('lines by the numbers of places (review 6 §14): path, forks, pairs, stages', () => {
  const E = [20, 20];
  const F = [30, 30];
  const lines = (begin, transition, end) => connectLines('path', begin, transition, end).map((line) => [line.stage, line.coordinates]);
  assert.deepEqual(connectGeometry('path', [A], [B], [C]), { type: 'LineString', coordinates: [A, B, C] });
  assert.equal(connectGeometry('none', [A], [], [B]), null);
  assert.deepEqual(lines([A], [], [B, C, D]), [[2, [A, B]], [2, [A, C]], [2, [A, D]]], 'one begin, several ends: forks from the begin');
  assert.deepEqual(lines([B, C], [], [A]), [[0, [B, A]], [0, [C, A]]], 'several begins into the single end');
  assert.deepEqual(lines([A, B], [C, D, F], [E, B]), [[0, [A, C]], [0, [B, C]], [1, [C, D, F]], [2, [F, E]], [2, [F, B]]],
    'begins fork into the first transition, ends from the last one (B≠T: shared path, §17)');
  assert.deepEqual(lines([A, B], [C], [E]), [[0, [A, C]], [0, [B, C]], [1, [C, E]]], 'begin forks, then the path to the single end');
  assert.deepEqual(lines([A], [B, C], [E]), [[1, [A, B, C, E]]], 'begin and end on the path');
  assert.deepEqual(lines([A, B], [], [D, C]), [[1, [A, D]], [1, [B, C]]], 'pairs');
  assert.deepEqual(lines([A, B, E], [], [D, C]), [], 'unequal begins and ends: not supported (§17)');
  assert.deepEqual(lines([A, B], [], [D, C, E]), [], 'unequal begins and ends: not supported (§17)');
  assert.deepEqual(lines([], [A, B], []), [[1, [A, B]]], 'transitions only');
  assert.deepEqual(lines([A], [], []), [], 'one place: no line');
  assert.deepEqual(lines([A, B], [], []), [], 'begin points only: no line');
  assert.deepEqual(connectLines('arc_noarrow', [A, B], [C], []).map((line) => line.stage), [0, 0], 'arc keeps the stages');
});

test('a polyline transition is the path (review 8 §16): from its first point, along it, from its last point', () => {
  const E = [20, 20];
  const route = [[2, 0], [4, 3], [6, 0]];
  const lines = (begin, transition, end) => connectLines('path', begin, transition, end).map((line) => [line.stage, line.coordinates]);
  assert.deepEqual(lines([A], [route], [C]), [[1, [A, ...route, C]]], 'begin → the polyline → end');
  assert.deepEqual(lines([A, D], [route], [C, E]),
    [[0, [A, route[0]]], [0, [D, route[0]]], [1, route], [2, [route[2], C]], [2, [route[2], E]]],
    'begin forks into its first point, end forks from its last point');
  assert.deepEqual(lines([A], [B, route], [C]), [[1, [A, B, ...route, C]]], 'a point, then the polyline: in order');
  assert.deepEqual(lines([route[0]], [route], [route[2]]), [[1, route]], 'places on its ends: no repeated points');
  assert.deepEqual(lines([], [route], []), [[1, route]], 'the polyline alone');
  const arc = connectLines('arc', [A], [route], [C])[0].coordinates;
  const start = arc.findIndex((point) => point[0] === route[0][0] && point[1] === route[0][1]);
  assert.equal(start, 24, 'the connector to its first point is a curve');
  assert.deepEqual(arc.slice(start, start + 3), route, 'the polyline as it is');
  assert.equal(arc.length, 24 + 3 + 24, 'two curved connectors around the polyline');
  assert.deepEqual(arrowPoints({ type: 'LineString', coordinates: arc })[0].coordinates, C, 'the arrow at the end');
});

test('triplets and branches by the numbers of places (§17, Slavs dataset rules)', () => {
  const [E, F, G] = [[20, 20], [30, 30], [40, 40]];
  const route = [[2, 0], [4, 3], [6, 0]];
  const lines = (begin, transition, end) => connectLines('path', begin, transition, end).map((line) => [line.stage, line.coordinates]);
  assert.deepEqual(lines([A, B], [C, D], [E, F]), [[1, [A, C, E]], [1, [B, D, F]]], 'B=T=E: independent triplets');
  assert.deepEqual(lines([A], [B], [E, F, G]), [[1, [A, B, E]], [2, [B, F]], [2, [B, G]]], 'B=T, E>T: triplet, then branches');
  assert.deepEqual(lines([A, B], [C, D], [E, F, G]), [[1, [A, C, E]], [1, [B, D, F]], [2, [D, G]]], 'branches from the last transition');
  assert.deepEqual(lines([A], [C, D], [E]), [[1, [A, C, D, E]]], 'shared path');
  assert.deepEqual(lines([A, B], [C], [E, F]), [[0, [A, C]], [0, [B, C]], [2, [C, E]], [2, [C, F]]], 'shared: B≠T');
  assert.deepEqual(lines([A, B], [route, C], [E, F]), [[1, [A, ...route, E]], [1, [B, C, F]]], 'a polyline counts as one transition');
  assert.deepEqual(finalLines(connectLines('path', [A], [B], [E, F, G])).length, 3, 'arrows at all three ends');
});

test('one begin and several polyline transitions (§19): each polyline is a route of its own', () => {
  const [E, F, G] = [[20, 20], [30, 30], [40, 40]];
  const north = [[2, 1], [4, 3], [6, 1]];
  const south = [[2, -1], [4, -3], [6, -1]];
  const lines = (begin, transition, end) => connectLines('path', begin, transition, end).map((line) => [line.stage, line.coordinates]);
  assert.deepEqual(lines([A], [north, south], [E, F]), [[1, [A, ...north, E]], [1, [A, ...south, F]]], 'two routes from the begin');
  assert.equal(finalLines(connectLines('path', [A], [north, south], [E, F])).length, 2, 'an arrow at each end');
  assert.deepEqual(lines([A], [north, south], [E, F, G]), [[1, [A, ...north, E]], [1, [A, ...south, F]], [2, [south[2], G]]],
    'the further end branches from the last polyline');
  assert.deepEqual(lines([A], [B, C], [E, F]), [[1, [A, B, C]], [2, [C, E]], [2, [C, F]]], 'points: shared path');
  assert.deepEqual(lines([A], [B, south], [E, F]), [[1, [A, B, ...south]], [2, [south[2], E]], [2, [south[2], F]]],
    'a point and a polyline: shared path');
  assert.deepEqual(lines([A], [north, south], [E]), [[1, [A, ...north, ...south, E]]], 'a single end: one route');
});

test('arrows only where no other line goes on', () => {
  const lines = connectLines('path', [A, B], [C, D, [40, 40]], [[20, 20], [30, 30]]);
  assert.deepEqual(finalLines(lines).map((line) => line.stage), [2, 2], 'the end forks only');
  assert.equal(finalLines(connectLines('path', [A, B], [C], [])).length, 2, 'begin forks into a single transition: both final');
  assert.equal(finalLines(connectLines('path', [A], [B], [A])).length, 1, 'a round trip keeps its arrow');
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
  // one animation duration for the flight and the path / morph; fades not longer; own steps keep theirs (§21)
  const times = (animation, duration) => animationSteps(animation, duration).map((step) => step.duration);
  assert.deepEqual(times({ preset: 'draw_path' }, 5000), [1500, 400, 400, 5000, 400], 'the flight at most 1500 before a path');
  assert.deepEqual(times({ preset: 'follow_path' }, 200), [200, 200, 200, 200]);
  assert.deepEqual(times({ preset: 'morph' }, 6000), [1500, 6000]);
  assert.deepEqual(times({ preset: 'morph' }, 0), [0, 0]);
  assert.deepEqual(times({ preset: 'fly' }, 6000), [6000], 'the only animation');
  assert.deepEqual(times({ preset: 'none' }, 5000), [0]);
  assert.deepEqual(times({ preset: 'custom', steps: [{ action: 'fly' }, { action: 'fade_in', duration: 900 }] }, 300), [300, 900]);
  assert.deepEqual([...hiddenScopes(animationSteps({ preset: 'draw_path' }))].sort(), ['begin', 'end', 'line', 'transition']);
  assert.deepEqual([...hiddenScopes(animationSteps({ preset: 'follow_path' }))].sort(), ['begin', 'end'], 'the line stays: a marker follows it');
  assert.deepEqual([...hiddenScopes(animationSteps({ preset: 'morph' }))], ['end'], 'the end polygon appears after the morph');
  assert.equal(hiddenScopes(animationSteps({ preset: 'fly' })).size, 0);
});

test('element features: one line per fork with its stage, arrows at the final ends only', () => {
  const point = (coordinates) => ({ type: 'Point', coordinates });
  const element = { id: 5, places: { begin: [point(A)], transition: [point(B)], end: [point(C)] } };
  const roles = (features) => features.map((feature) => feature.properties.role);
  assert.deepEqual(roles(elementFeatures(element, { connect: 'path' })), ['begin', 'transition', 'end', 'line', 'arrow']);
  assert.deepEqual(roles(elementFeatures(element, { connect: 'path_noarrow' })), ['begin', 'transition', 'end', 'line'], 'no arrows');
  assert.deepEqual(roles(elementFeatures(element, { connect: 'smooth' })), ['begin', 'transition', 'end', 'line', 'arrow']);
  assert.deepEqual(roles(elementFeatures(element, { connect: 'smooth_noarrow' })), ['begin', 'transition', 'end', 'line']);
  assert.deepEqual(roles(elementFeatures(element, { connect: 'star' })), ['begin', 'transition', 'end', 'line', 'arrow'], 'older star = path');
  assert.deepEqual(roles(elementFeatures(element, { connect: true })), ['begin', 'transition', 'end', 'line', 'arrow'], 'older true = path');
  const forks = { id: 7, places: { begin: [point(A), point(D)], transition: [point(B)], end: [point(C), point([20, 0])] } };
  const features = elementFeatures(forks, { connect: 'arc' });
  assert.deepEqual(features.filter((feature) => feature.properties.role === 'line').map((feature) => [feature.geometry.type, feature.properties.stage]),
    [['LineString', 0], ['LineString', 0], ['LineString', 2], ['LineString', 2]], 'a single transition: no main path');
  assert.equal(roles(features).filter((role) => role === 'arrow').length, 2, 'arrows at the two ends only');
  const square = (x) => ({ type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] });
  const change = { id: 6, places: { begin: [square(0)], transition: [], end: [square(5)] } };
  assert.deepEqual(roles(elementFeatures(change, { connect: 'change' })), ['begin', 'end'], 'older change = no line');
  assert.deepEqual(elementFeatures(change, { connect: 'path' }).find((feature) => feature.properties.role === 'line').geometry.coordinates,
    [[0.5, 0.5], [5.5, 0.5]], 'polygons: from centre to centre');
  const lineOf = (places) => elementFeatures({ id: 8, places }, { connect: 'path' })
    .find((feature) => feature.properties.role === 'line').geometry.coordinates;
  const route = { type: 'LineString', coordinates: [[2, 0], [4, 3], [6, 0]] };
  assert.deepEqual(lineOf({ begin: [point(A)], transition: [route], end: [point(C)] }), [A, [2, 0], [4, 3], [6, 0], C],
    'a polyline transition: along it');
  const parts = { type: 'MultiLineString', coordinates: [[[2, 0], [4, 3]], [[5, 3], [6, 0]]] };
  assert.deepEqual(lineOf({ begin: [point(A)], transition: [parts], end: [point(C)] }), [A, [2, 0], [4, 3], [5, 3], [6, 0], C],
    'a multi-line: its parts one after another');
  assert.deepEqual(lineOf({ begin: [point(A)], transition: [square(4)], end: [point(C)] }), [A, [4.5, 0.5], C],
    'a polygon transition: its centre');
  assert.deepEqual(lineOf({ begin: [route], transition: [], end: [point(C)] }), [[2, 0], [4, 3], [6, 0], C], 'a polyline begin: along it (§30)');
  assert.deepEqual(lineOf({ begin: [point(A)], transition: [], end: [route] }), [A, [2, 0], [4, 3], [6, 0]], 'a polyline end: along it');
  assert.deepEqual(lineOf({ begin: [parts], transition: [square(8)], end: [parts] }),
    [[2, 0], [4, 3], [5, 3], [6, 0], [8.5, 0.5], [2, 0], [4, 3], [5, 3], [6, 0]], 'multi-lines');
  for (const connect of ['arc', 'smooth']) {
    const line = elementFeatures({ id: 9, places: { begin: [route], transition: [], end: [square(8)] } }, { connect })
      .find((feature) => feature.properties.role === 'line').geometry.coordinates;
    assert.deepEqual([line[0], line.at(-1)], [[2, 0], [8.5, 0.5]], connect);
  }
  // the polylines on a line are drawn as the line only; points and polygons keep their role (§30)
  assert.deepEqual(roles(elementFeatures({ id: 9, places: { begin: [route], transition: [route], end: [square(8)] } }, { connect: 'path' })),
    ['end', 'line', 'arrow']);
  assert.deepEqual(roles(elementFeatures({ id: 9, places: { begin: [route], transition: [], end: [route] } }, { connect: 'none' })),
    ['begin', 'end'], 'No line: the places only');
});

test('element features: each line and place keeps the paths of its own places for the thematic maps (§30)', () => {
  const line = (coordinates) => ({ type: 'LineString', coordinates });
  const path = (field, id) => ({ code: `100:lt${field}:12`, recordIDs: ['5', String(id)] });
  const element = {
    id: 5,
    places: { begin: [line([[0, 0], [1, 1]]), line([[0, 9], [1, 8]])], transition: [line([[2, 1], [3, 2]]), line([[2, 8], [3, 7]])],
      end: [{ type: 'Point', coordinates: [5, 5] }, { type: 'Point', coordinates: [5, 5] }] },
    placeRecords: {
      begin: [{ id: 14034, path: path(1087, 14034) }, { id: 14033, path: path(1087, 14033) }],
      transition: [{ id: 14038, path: path(1088, 14038) }, { id: 14039, path: path(1088, 14039) }],
      end: [{ id: 13995, path: path(864, 13995) }, { id: 13995, path: path(864, 13995) }]
    }
  };
  const features = elementFeatures(element, { connect: 'smooth' });
  assert.deepEqual(features.map((feature) => feature.properties.role), ['end', 'end', 'line', 'line', 'arrow', 'arrow'],
    'the polylines are the lines; the end points keep their role');
  const ids = (feature) => feature.properties._placePaths.map((item) => item.recordIDs[1]);
  const lines = features.filter((feature) => feature.properties.role === 'line');
  assert.deepEqual(lines.map(ids), [['14034', '14038', '13995'], ['14033', '14039', '13995']], 'triplets');
  assert.deepEqual(lines[0].geometry.coordinates[0], [0, 0], 'from the first point of the begin polyline');
  assert.deepEqual(features.filter((feature) => feature.properties.role === 'arrow').map(ids), lines.map(ids));
  assert.deepEqual(ids(features[0]), ['13995']);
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

  // polygon transitions one after another, others skipped (27q4 §26)
  const targets = [];
  const animate = api.animateLayer;
  api.animateLayer = async (id, step) => { const list = step.targets || (step.target ? [step.target] : []); if (list.length) targets.push(list.map((item) => item.coordinates[0][0][0]).join('+')); return animate(id, step); };
  const run = async (list) => {
    calls.length = 0;
    targets.length = 0;
    await binding.showElement(list);
    return calls.filter((call) => !['add', 'remove'].includes(call[0])).map((call) => call[0]);
  };
  const route = [feature('begin', square(1)), feature('transition', square(2)), feature('transition', { type: 'Point', coordinates: A }),
    feature('transition', square(3)), feature('end', square(4))];
  assert.deepEqual(await run(route), ['hide', 'fly', 'morph', 'morph', 'morph', 'show', 'hide']);
  assert.deepEqual(targets, ['2', '3', '4']);
  assert.deepEqual(calls.filter((call) => call[0] === 'add').map((call) => call[2]), ['begin', 'transition', 'end'],
    'only the point transition is drawn as a place');
  assert.deepEqual(await run([...route.slice(0, 4), feature('end', { type: 'Point', coordinates: C })]),
    ['hide', 'fly', 'morph', 'morph', 'fade_in'], 'an end point: the last shape stays');
  assert.deepEqual(await run([feature('begin', { type: 'Point', coordinates: A }), ...route.slice(1)]), ['hide', 'fly', 'fade_in']);
  assert.equal(calls.filter((call) => call[2] === 'transition+transition+transition').length, 1, 'no begin polygon: no morph, all drawn');
  // several end polygons are the targets of the last change together (split, §27)
  assert.deepEqual(await run([...route, feature('end', square(6))]), ['hide', 'fly', 'morph', 'morph', 'morph', 'show', 'hide']);
  assert.deepEqual(targets, ['2', '3', '4+6']);
});

test('fade in one by one without a line; fade in and out keeps the last places (27q4 §28)', () => {
  const feature = (role) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: A }, properties: { role } });
  const of = (preset, duration, ...roles) => elementSteps({ preset }, animationSteps({ preset }, duration), roles.map(feature));
  const flag = (steps, name) => steps.filter((step) => step[name]).map((step) => step.scope);
  assert.deepEqual(flag(of('fly_fade', 1500, 'begin', 'transition', 'transition', 'end'), 'sequence'), ['transition']);
  assert.deepEqual(flag(of('fly_fade', 1500, 'begin', 'transition', 'end', 'line'), 'sequence'), [], 'with a line: all at once');
  const steps = of('fade_in_out', 3000, 'begin', 'transition', 'end');
  assert.deepEqual(steps.map((step) => [step.action, step.scope, step.duration]), [['fly', undefined, 1500],
    ['fade_in_out', 'begin', 3000], ['fade_in_out', 'transition', 3000], ['fade_in', 'end', 600]]);
  assert.deepEqual(flag(steps, 'sequence'), ['transition']);
  assert.deepEqual(flag(steps, 'keepLast'), []);
  assert.deepEqual([...hiddenScopes(steps)].sort(), ['begin', 'end', 'transition']);
  assert.deepEqual(flag(of('fade_in_out', 3000, 'begin', 'transition'), 'keepLast'), ['transition']);
  assert.deepEqual(flag(of('fade_in_out', 3000, 'place'), 'keepLast'), ['begin']);
  assert.deepEqual(of('fade_in_out', 0, 'begin', 'end'), [{ action: 'fly', duration: 0 }], 'no animation: all shown');
});

test('binding: no wait when the map already shows the place (the Map module says false)', async () => {
  const calls = [];
  let same = false;
  const api = {
    getActiveMapDocument: () => ({ id: 'dyn' }),
    addLayer: async () => ({ id: `l${calls.length}` }),
    removeLayer: async () => {},
    flyTo: async (bounds, options) => {
      assert.equal(options.skipSame, true);
      if (same) return false;
      calls.push(['fly', options.duration]);
      return true;
    },
    animateLayer: async (id, step) => { if (step.action === 'draw_line') calls.push(['draw', step.duration]); return true; }
  };
  const line = (x) => [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[x, 10], [x + 10, 20]] }, properties: { role: 'line' } }];
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { duration: 60, animation: { preset: 'draw_path' } } } });
  await binding.showElement(line(0));
  same = true;
  await binding.showElement(line(0.1));
  same = false;
  await binding.showElement(line(5));
  assert.deepEqual(calls, [['fly', 60], ['draw', 60], ['draw', 60], ['fly', 60], ['draw', 60]]);
  // skipped: the path does not wait for the 1500 of the flight
  binding.map = { duration: 6000, animation: { preset: 'draw_path' } };
  same = true;
  const start = Date.now();
  await binding.showElement(line(5.1));
  assert.ok(Date.now() - start < 1000);
  assert.deepEqual(calls.at(-1), ['draw', 6000]);
});

test('several begin polylines without transitions and ends: each is a line of its own (27q4 §35, record 13518)', () => {
  const first = [[0, 0], [5, 5], [10, 0]];
  const second = [[20, 0], [25, 5], [30, 0], [35, 5]];
  const lines = (begin, transition, end) => connectLines('path', begin, transition, end).map((line) => [line.stage, line.coordinates]);
  assert.deepEqual(lines([first, second], [], []), [[1, first], [1, second]]);
  assert.deepEqual(lines([], [], [first, second]), [[1, first], [1, second]], 'ends only: the same');
  assert.deepEqual(lines([first, A, second], [], []), [[1, first], [1, second]], 'a point is not a line');
  assert.deepEqual(connectLines('smooth', [first, second], [], []).map((line) => line.coordinates.length), [33, 49], 'two smooth curves');

  const line = (coordinates) => ({ type: 'LineString', coordinates });
  const element = { id: 13518, places: { begin: [line(first), line(second), { type: 'Point', coordinates: A }] } };
  assert.deepEqual(elementFeatures(element, { connect: 'smooth' }).map((item) => item.properties.role), ['begin', 'line', 'line', 'arrow', 'arrow'],
    'the polylines are drawn only as their smooth lines, the point as a place');
  assert.deepEqual(elementFeatures(element, { connect: 'none' }).map((item) => item.properties.role), ['begin', 'begin', 'begin']);
});

test('smooth path: one curve exactly through the places, polylines too; two places stay straight (27q4 §23)', () => {
  const [line] = connectLines('smooth', [[0, 0]], [[10, 10], [11, 0]], [[60, 5]]);
  const places = [[0, 0], [10, 10], [11, 0], [60, 5]];
  assert.equal(line.coordinates.length, 3 * 16 + 1);
  assert.ok(line.coordinates.flat().every(Number.isFinite));
  assert.deepEqual(places.map((place) => line.coordinates.findIndex((point) => point[0] === place[0] && point[1] === place[1])), [0, 16, 32, 48]);
  // no corner: the direction turns little from one piece to the next, also at the places
  const direction = line.coordinates.slice(1).map((point, index) => Math.atan2(point[1] - line.coordinates[index][1], point[0] - line.coordinates[index][0]));
  const turns = direction.slice(1).map((value, index) => Math.abs(Math.atan2(Math.sin(value - direction[index]), Math.cos(value - direction[index]))));
  assert.ok(Math.max(...turns) < 0.6, `largest turn ${Math.max(...turns)}`);

  assert.deepEqual(connectLines('smooth', [A], [], [B]), connectLines('path', [A], [], [B]), 'two places: straight');
  const route = [[0, 0], [5, 5], [10, 0]];
  assert.equal(connectLines('smooth', [], [route], [])[0].coordinates.length, 33, 'a polyline is smoothed');
  const long = Array.from({ length: 900 }, (_, index) => [index / 10, index % 2]);
  assert.equal(connectLines('smooth', [], [long], [])[0].coordinates.length, 900, 'a long digitised route stays');
  assert.deepEqual(connectLines('smooth', [A, B], [C], []).map((item) => item.stage), connectLines('path', [A, B], [C], []).map((item) => item.stage));

  // the polyline place is drawn as the smooth line only (§30); the stored geometry is not changed
  const stored = { type: 'LineString', coordinates: [[5, 5], [8, 9], [12, 3]] };
  const element = { id: 1, places: { begin: [{ type: 'Point', coordinates: A }], transition: [stored], end: [{ type: 'Point', coordinates: [20, 5] }] } };
  const features = elementFeatures(element, { connect: 'smooth' });
  assert.equal(features.find((item) => item.properties.role === 'transition'), undefined);
  const whole = features.find((item) => item.properties.role === 'line').geometry.coordinates;
  assert.deepEqual(whole.slice(16, 49).filter((point) => stored.coordinates.some((item) => item[0] === point[0] && item[1] === point[1])), stored.coordinates);
  assert.equal(stored.coordinates.length, 3);
  assert.equal(elementFeatures(element, { connect: 'none' }).find((item) => item.properties.role === 'transition').geometry, stored, 'no line: the polyline as stored');
  assert.deepEqual(elementMapSettings('connect: smooth_noarrow'), { connect: 'smooth_noarrow' });
  assert.equal(normalizeConnect({ connect: 'smooth' }), 'smooth');
});

test('element override (field Animation and Styles, 27q4 §10): text or JSON; unknown and legacy values give nothing', () => {
  assert.deepEqual(elementMapSettings('connect: arc\nanimation: draw_path'),{ connect: 'arc', animation: { preset: 'draw_path' } });
  assert.deepEqual(elementMapSettings('connect=pairs; animation=none'), { connect: 'path', animation: { preset: 'none' } }, 'older pairs');
  assert.deepEqual(elementMapSettings(['{"connect":"change","animation":"morph"}']), { connect: 'none', animation: { preset: 'morph' } }, 'older change');
  assert.deepEqual(elementMapSettings('connect: arc_noarrow'), { connect: 'arc_noarrow' });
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

  // Hide in legend: its fields are marked, the title is of the other one; all hidden: the joined one too (plan 44)
  const partly = combinedThematicSymbology({ thematic: [{ ...dash, hideInLegend: true }, colour] }).thematic[0];
  assert.deepEqual(partly.fields.map((field) => field.hideInLegend === true), [true, false]);
  assert.equal(partly.title, 'Nation');
  assert.equal(partly.hideInLegend, undefined);
  const hidden = combinedThematicSymbology({ thematic: [{ ...dash, hideInLegend: true }, { ...colour, hideInLegend: true }] }).thematic[0];
  assert.equal(hidden.hideInLegend, true);
  assert.equal(hidden.title, 'Movement + Nation');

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

test('binding: keep up to the current element — one story layer in own styles, filtered by element (27q4 §15)', async () => {
  const calls = [];
  let serial = 0;
  const api = {
    getActiveMapDocument: () => ({ id: 'dyn' }),
    addLayer: async (definition) => {
      const id = `l${++serial}`;
      calls.push(['add', id, definition]);
      return { id };
    },
    removeLayer: async (id) => { calls.push(['remove', id]); },
    animateLayer: async (id, step) => { calls.push([step.action, id, step.ids]); return true; }
  };
  const RED = { color: '#ff0000' };
  const feature = (id, role, geometry) => ({ type: 'Feature', geometry, properties: { story_ID: id, rec_ID: id, role } });
  const features = [
    feature(1, 'begin', { type: 'Point', coordinates: A }),
    feature(1, 'line', { type: 'LineString', coordinates: [A, B] }),
    { ...feature(1, 'arrow', { type: 'Point', coordinates: B }), properties: { story_ID: 1, rec_ID: 1, role: 'arrow', bearing: 90 } },
    feature(2, 'end', { type: 'Point', coordinates: C })
  ];
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { keep: 'past', symbology: { line: RED } } } });
  await binding.showStory(features, { symbologyOf: (id) => (id === 2 ? { end: { color: '#00ff00' } } : null) });
  const [, id, definition] = calls.find((call) => call[0] === 'add');
  assert.equal(definition.options?.startHidden, true, 'added hidden');
  const styles = definition.source.data.features.map((item) => item.properties._symbology);
  assert.deepEqual(styles[1], RED, 'the line in the line symbology of the story map');
  assert.equal(styles[2].iconFont, 'fa-location-arrow', 'the arrow in its own style');
  assert.equal(definition.source.data.features[2].properties.iconRotate, 45, 'turned as when current');
  assert.deepEqual(styles[3], { color: '#00ff00' }, 'the own symbology of element 2');
  assert.deepEqual(calls.at(-1), ['filter', id, []], 'nothing kept before a current element');
  await binding.keepUpTo([1]);
  assert.deepEqual(calls.at(-1), ['filter', id, [1]]);
  assert.equal(calls.filter((call) => call[0] === 'add').length, 1, 'the layer is not added again');

  calls.length = 0;
  binding.map = { keep: 'all' };
  await binding.showStory(features);
  const all = calls.find((call) => call[0] === 'add')[2];
  assert.equal(all.style.color, '#777777', 'the whole story: grey as before');
  assert.equal(all.source.data.features[0].properties._symbology, undefined);
  await binding.keepUpTo([1]);
  assert.equal(calls.some((call) => call[0] === 'filter'), false, 'no filter for the whole story');

  // polygons only while their element is current (27q4 §31, 2026-12-24)
  const square = [[A, B, C, A]];
  const polygons = [
    feature(1, 'begin', { type: 'Polygon', coordinates: square }),
    feature(2, 'end', { type: 'MultiPolygon', coordinates: [square] })
  ];
  for (const keep of ['past', 'all']) {
    calls.length = 0;
    binding.map = { keep };
    await binding.showStory([...features, ...polygons]);
    const added = calls.find((call) => call[0] === 'add')[2].source.data.features;
    assert.equal(added.length, features.length, `no polygons kept (${keep})`);
    calls.length = 0;
    await binding.showStory(polygons);
    assert.equal(calls.some((call) => call[0] === 'add'), false, `no layer for polygons only (${keep})`);
  }
});
