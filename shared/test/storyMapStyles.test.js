/**
 * Story map *Animation and styles* (plan 27q4 §11): the form of the story map and of one element, the symbology by role
 * (older keys), the element's own values over those of the story map, the JSON of field 2-1090, and the binding with
 * a style per role and the moving symbol.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveMap, elementMapSettings, normalizeSymbology } from '../src/widgets/storymap/storyMapPatterns.js';
import { normalizeStoryMapSettings } from '../src/widgets/storymap/storyMapModel.js';
import {
  describeElementStyles, describeNetwork, elementStylesValue, networkFormValues, networkFromValues, storyAnimationFields, storyStylesFields, stylesFormValues, stylesFromValues
} from '../src/widgets/storymap/storyMapStyles.js';
import { activeNetwork, normalizeNetwork } from '../src/widgets/storymap/networkSettings.js';
import { CONNECT_SAMPLES, connectSampleSvg } from '../src/widgets/storymap/connectSamples.js';
import { STORY_CONNECTS } from '../src/widgets/storymap/storyMapPatterns.js';
import { DEFAULT_ELEMENT_STYLE, DEFAULT_LINE_STYLE, StoryMapBinding, arrowStyle } from '../src/widgets/storymap/storyMapBinding.js';

const RED = { color: '#ff0000' };
const BLUE = { color: '#0000ff' };

test('symbology by role; the older element and line symbology are read once', () => {
  assert.deepEqual(normalizeSymbology({ elementSymbology: RED, lineSymbology: BLUE }),
    { common: null, begin: RED, transition: RED, end: RED, mover: null, line: BLUE });
  assert.deepEqual(normalizeSymbology({ symbology: { end: BLUE, mover: {} }, elementSymbology: RED }),
    { common: null, begin: RED, transition: RED, end: BLUE, mover: null, line: null }, 'own role first; an empty symbology is none');
  const settings = normalizeStoryMapSettings({ map: { elementSymbology: RED } });
  assert.equal('elementSymbology' in settings.map, false, 'the older keys are dropped');
  assert.deepEqual(settings.map.symbology.begin, RED);
});

test('form fields: the same fields for the story map and an element; the element ones may be empty', () => {
  const names = (fields) => fields.map((field) => field.name);
  const expected = ['begin', 'transition', 'end', 'connect', 'commonSymbology', 'individualSymbology',
    'beginSymbology', 'transitionSymbology', 'endSymbology', 'lineSymbology'];
  assert.deepEqual(names(storyAnimationFields()), ['animation', 'duration', 'moverSymbology'], 'a section of its own (§24)');
  assert.deepEqual(storyStylesFields().filter((field) => field.req).map((field) => field.name), ['begin'], 'the others are optional properties');
  assert.deepEqual(names(storyStylesFields()), expected);
  assert.deepEqual(names(storyStylesFields({ inherit: true })), expected);
  const connect = storyStylesFields({ inherit: true }).find((field) => field.name === 'connect');
  assert.equal(connect.clearable, true);
  assert.equal(storyStylesFields().find((field) => field.name === 'connect').clearable, false);
});

test('story map: form values ↔ settings', () => {
  const map = normalizeStoryMapSettings({
    map: { places: { begin: ['48:28'] }, connect: 'arc', animation: { preset: 'follow_path' }, duration: 800,
      symbology: { begin: RED, mover: BLUE } }
  }).map;
  const values = stylesFormValues(map);
  assert.deepEqual(values.begin, ['48:28']);
  assert.equal(values.connect, 'arc');
  assert.equal(values.animation, 'follow_path');
  assert.equal(values.beginSymbology, JSON.stringify(RED));
  assert.equal(values.lineSymbology, '');
  const back = stylesFromValues(values);
  assert.deepEqual(back.places, { begin: ['48:28'], transition: [], end: [] });
  assert.deepEqual(back.symbology, { common: null, begin: RED, transition: null, end: null, mover: BLUE, line: null });
  assert.equal(back.duration, 800);
  const custom = { preset: 'custom', steps: [{ action: 'fly' }] };
  assert.deepEqual(stylesFromValues({ ...values, animation: 'custom' }, { previous: { animation: custom } }).animation, custom,
    'own steps stay');
});

test('common symbology: own role, own common, role of the story map, its common (27q4 §24.5)', () => {
  const GREEN = { color: '#00ff00' };
  const map = { symbology: { common: RED, line: BLUE } };
  const of = (own) => effectiveMap(map, own).symbology;
  assert.deepEqual(of(null), { begin: RED, transition: RED, end: RED, mover: null, line: BLUE }, 'not the moving symbol');
  assert.deepEqual(of({ symbology: { common: GREEN } }).line, GREEN, 'the common one of the element before the line of the story map');
  assert.deepEqual(of({ symbology: { common: GREEN, end: BLUE } }), { begin: GREEN, transition: GREEN, end: BLUE, mover: null, line: GREEN });
  assert.deepEqual(of({ symbology: { end: BLUE } }).begin, RED);
});

test('Individual symbology: ticked when one is defined; off: only the common one is kept', () => {
  const symbology = { common: RED, line: BLUE };
  const values = stylesFormValues({ symbology });
  assert.equal(values.individualSymbology, true);
  assert.equal(stylesFormValues({ symbology: { common: RED, mover: BLUE } }).individualSymbology, false);
  assert.deepEqual(stylesFromValues(values, { inherit: true }).symbology, symbology);
  assert.deepEqual(stylesFromValues({ ...values, individualSymbology: false }, { inherit: true }).symbology, { common: RED });
  assert.deepEqual(networkFromValues(networkFormValues([], { symbology }), true).symbology, symbology);
});

test('element: only what is set; JSON of field 2-1090 and back; the older text is read', () => {
  const own = stylesFromValues({ begin: [], connect: 'arc_noarrow', animation: null, duration: '', endSymbology: JSON.stringify(RED) }, { inherit: true });
  assert.deepEqual(own, { connect: 'arc_noarrow', symbology: { end: RED } });
  assert.equal(stylesFromValues({ connect: 'smooth' }, { inherit: true }).connect, 'smooth');
  assert.equal(stylesFromValues({ connect: 'smooth' }).connect, 'smooth');
  const value = elementStylesValue(own);
  assert.deepEqual(elementMapSettings(value), own);
  assert.equal(elementStylesValue(stylesFromValues({}, { inherit: true })), '', 'nothing set: no value');
  assert.deepEqual(elementMapSettings(JSON.stringify({ places: { begin: ['48:lt134:12:28', 'bad'] }, duration: 0 })),
    { places: { begin: ['48:lt134:12:28'], transition: [], end: [] }, duration: 0 });
  assert.deepEqual(stylesFormValues(elementMapSettings('connect: arc; animation: draw_path')).animation, 'draw_path');
  assert.equal(describeElementStyles(elementMapSettings(value)), 'Arc without arrows, 1 style');
});

test('the element values over those of the story map: places as a whole, symbology per role', () => {
  const map = normalizeStoryMapSettings({
    map: { places: { begin: ['48:28'], end: ['48:lt864:12:28'] }, connect: 'path', duration: 1500, symbology: { begin: RED, line: BLUE } }
  }).map;
  assert.equal(effectiveMap(map, {}).connect, 'path');
  const mine = effectiveMap(map, { places: { begin: ['48:lt134:12:28'], transition: [], end: [] }, connect: 'arc', symbology: { begin: BLUE } });
  assert.deepEqual(mine.places.end, [], 'own places replace all three roles');
  assert.equal(mine.connect, 'arc');
  assert.equal(mine.duration, 1500);
  assert.deepEqual(mine.symbology.begin, BLUE);
  assert.deepEqual(mine.symbology.line, BLUE, 'a role the element has not: the story map one');
});

test('binding: a style per role, the default style without one, the moving symbol for Follow the path', async () => {
  const added = [];
  const steps = [];
  const api = {
    getActiveMapDocument: () => ({ id: 'dyn' }),
    addLayer: async (layer) => {
      added.push([layer.title, layer.style, layer.source.data.features.map((feature) => feature.properties.role).join('+')]);
      return { id: 'l' + added.length };
    },
    removeLayer: async () => {},
    flyTo: async () => {},
    animateLayer: async (id, step) => { steps.push(step); return true; }
  };
  const feature = (role, geometry) => ({ type: 'Feature', geometry, properties: { role } });
  const features = [
    feature('begin', { type: 'Point', coordinates: [0, 0] }),
    feature('end', { type: 'Point', coordinates: [5, 5] }),
    feature('line', { type: 'LineString', coordinates: [[0, 0], [5, 5]] })
  ];
  const map = normalizeStoryMapSettings({ map: { duration: 0, animation: { preset: 'follow_path' }, symbology: { begin: RED, mover: BLUE } } }).map;
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map } });
  await binding.showElement(features);
  const style = (role) => added.find((item) => item[2] === role)[1];
  assert.deepEqual(style('begin'), RED);
  assert.deepEqual(style('end'), { ...DEFAULT_ELEMENT_STYLE });
  assert.deepEqual(style('line'), { ...DEFAULT_LINE_STYLE });
  assert.deepEqual(steps.find((step) => step.action === 'follow_path').style, BLUE);

  added.length = 0;
  steps.length = 0;
  await binding.showElement(features, { map: effectiveMap(map, { symbology: { end: BLUE }, animation: { preset: 'fly' } }) });
  assert.deepEqual(style('end'), BLUE, 'the element symbology');
  assert.equal(steps.some((step) => step.action === 'follow_path'), false, 'the element animation');
});

test('arrows: the location arrow icon in the colour of the line, turned by the bearing, the tip on the end', async () => {
  assert.deepEqual(arrowStyle(null), { iconType: 'iconfont', iconFont: 'fa-location-arrow', color: DEFAULT_LINE_STYLE.color });
  assert.equal(arrowStyle({ symbol: BLUE }).color, BLUE.color);
  const added = [];
  const api = {
    getActiveMapDocument: () => ({ id: 'dyn' }),
    addLayer: async (layer) => { added.push(layer); return { id: 'l' + added.length }; },
    removeLayer: async () => {},
    flyTo: async () => {}
  };
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { duration: 0, symbology: { line: RED } } } });
  await binding.showElement([{ type: 'Feature', geometry: { type: 'Point', coordinates: [5, 5] }, properties: { role: 'arrow', bearing: 90 } }]);
  assert.equal(added[0].style.color, RED.color);
  assert.deepEqual(added[0].source.data.features[0].properties, { role: 'arrow', bearing: 90, iconRotate: 45, iconTip: 45 });
});

test('Clear previous stories on map (review 9): only in the popup of one element, round trip, description', () => {
  assert.ok(!storyAnimationFields({ inherit: true }).some((field) => field.name === 'clearPrevious'), 'not for a Map layer');
  assert.ok(!storyAnimationFields().some((field) => field.name === 'clearPrevious'), 'not for the story map');
  const field = storyAnimationFields({ inherit: true, element: true }).find((item) => item.name === 'clearPrevious');
  assert.equal(field.type, 'boolean');
  const own = stylesFromValues({ clearPrevious: true }, { inherit: true });
  assert.deepEqual(own, { clearPrevious: true });
  const stored = elementStylesValue(own);
  assert.deepEqual(elementMapSettings(stored), { clearPrevious: true });
  assert.equal(stylesFormValues(elementMapSettings(stored)).clearPrevious, true);
  assert.deepEqual(stylesFromValues({ clearPrevious: false }, { inherit: true }), {});
  assert.equal(describeElementStyles({ clearPrevious: true }), 'clears earlier places');
  assert.equal(effectiveMap({}, { clearPrevious: true }).clearPrevious, undefined, 'not a setting of the map');
});

test('network of a Query Source (§24): form values ↔ settings, switched off keeps the values', () => {
  const stored = JSON.stringify({ places: { transition: ['10:lt240:48:lt134:12:28'], end: [] }, connect: 'arc', symbology: { line: RED, mover: BLUE }, duration: 5 });
  const network = normalizeNetwork(stored);
  assert.deepEqual(network, { places: { transition: ['10:lt240:48:lt134:12:28'], end: [] }, connect: 'arc', symbology: { line: RED } },
    'no animation, no moving symbol');
  assert.deepEqual(normalizeNetwork([stored]), network, 'a list of field values');
  assert.deepEqual(normalizeNetwork({ places: [], connect: 'path', symbology: [] }), { places: { transition: [], end: [] }, connect: 'path', symbology: {} },
    'empty objects of PHP');
  for (const value of [null, '', 'connect: arc', '[]', '{}', []]) assert.equal(normalizeNetwork(value), null);
  const values = networkFormValues(['10:28'], network);
  assert.deepEqual([values.begin, values.transition, values.connect, values.lineSymbology], [['10:28'], network.places.transition, 'arc', JSON.stringify(RED)]);
  assert.deepEqual(networkFromValues(values, true), network);
  const off = networkFromValues(values, false);
  assert.equal(off.network, false);
  assert.equal(activeNetwork(off), null);
  assert.deepEqual(networkFromValues(networkFormValues(['10:28'], JSON.stringify(off)), true), network, 'on again: the same values');
  assert.equal(networkFromValues(networkFormValues(['10:28'], null), false), null, 'nothing to keep');
  assert.equal(networkFromValues(networkFormValues([], null), true).connect, 'path');
  assert.equal(describeNetwork(network), 'network: Arc');
  assert.equal(describeNetwork(off), '');
  for (const connect of ['none', 'path']) {
    assert.equal(describeNetwork({ places: { transition: [], end: [] }, connect, symbology: {} }), '', 'nothing selected');
  }
});

test('samples of the connections: every sample has a line for every connection, arrows as on the map', () => {
  for (const connect of STORY_CONNECTS.filter((item) => item !== 'none')) {
    for (const sample of CONNECT_SAMPLES) {
      const svg = connectSampleSvg(sample, connect);
      assert.match(svg, /<polyline/, `${connect} ${sample.id}`);
      assert.equal(/is-arrow/.test(svg), !connect.endsWith('_noarrow'), `${connect} ${sample.id}`);
      assert.doesNotMatch(svg, /NaN|undefined/);
    }
  }
  const count = (id) => connectSampleSvg(CONNECT_SAMPLES.find((sample) => sample.id === id), 'path').match(/<polyline/g).length;
  assert.deepEqual([count('path'), count('pairs'), count('routes')], [1, 2, 2]);
});
