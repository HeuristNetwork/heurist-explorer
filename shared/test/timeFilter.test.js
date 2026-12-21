import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTimeRange, parseTemporalDate, timeSpansVisible } from '../src/utils/timeSpan.js';
import { temporalSpan } from '../src/widgets/storymap/storyMapModel.js';
import { storyElement } from '../src/widgets/storymap/storyMapService.js';
import { SyncEngine } from '../src/sync/SyncEngine.js';
import { ModuleHandle } from '../src/sync/ModuleHandle.js';

test('time spans of map features: overlap with the range, features without a date stay (plan 41 §4)', () => {
  assert.equal(parseTemporalDate('1347').toISOString(), '1347-01-01T00:00:00.000Z');
  assert.equal(parseTemporalDate('-0500-06').getUTCFullYear(), -500);
  assert.equal(parseTemporalDate('abc'), null);
  const range = normalizeTimeRange({ start: '1600-01-01', end: new Date(Date.UTC(1650, 0, 1)) });
  assert.ok(range.start < range.end);
  assert.equal(timeSpansVisible([['1630', '1631']], range), true);
  assert.equal(timeSpansVisible([['1347', '1351']], range), false);
  assert.equal(timeSpansVisible([['1347', '1351'], ['1640', '1640']], range), true);
  assert.equal(timeSpansVisible([['1500', '1900']], range), true);
  assert.equal(timeSpansVisible(null, range), true);
  assert.equal(timeSpansVisible([['?', '?']], range), true);
  assert.equal(timeSpansVisible([['1347', '1351']], null), true);
  assert.equal(normalizeTimeRange({ start: 'x' }), null);
  // a year or a month of a record is the whole year / month (2026-12-16)
  const may = normalizeTimeRange({ start: '1350-05-01', end: '1350-05-31' });
  assert.equal(timeSpansVisible([['1350', '1350']], may), true);
  assert.equal(timeSpansVisible([['1340', '1350']], may), true);
  assert.equal(timeSpansVisible([['1350-05', '1350-05']], normalizeTimeRange({ start: '1350-05-20', end: '1350-05-21' })), true);
  assert.equal(timeSpansVisible([['1350-04', '1350-04']], may), false);
  assert.equal(timeSpansVisible([['1349', '1349']], may), false);
  // years over 9999 as ISO text
  assert.equal(normalizeTimeRange({ start: '+010000-01-01', end: '+010999-12-31' }).start, Date.UTC(10000, 0, 1));
});

test('the time of a story element: day, month, year, temporal object, several date fields', () => {
  assert.deepEqual(temporalSpan('1630'), { start: '1630-01-01', end: '1630-12-31' });
  assert.deepEqual(temporalSpan('1630-02'), { start: '1630-02-01', end: '1630-02-28' });
  assert.deepEqual(temporalSpan('1804-05-14'), { start: '1804-05-14', end: '1804-05-14' });
  assert.deepEqual(temporalSpan('{"estMinDate":1347.0601,"estMaxDate":1351}'), { start: '1347-06-01', end: '1351-12-31' });
  assert.deepEqual(temporalSpan('-0044-03-15'), { start: '-0044-03-15', end: '-0044-03-15' });
  assert.equal(temporalSpan('unknown'), null);
  assert.deepEqual(temporalSpan('{"start":{"earliest":"0689"},"end":{"latest":"0734"}}'), { start: '0689-01-01', end: '0734-12-31' }, 'without estimates');
  assert.deepEqual(temporalSpan('{"timestamp":{"in":"0732","type":"s"}}'), { start: '0732-01-01', end: '0732-12-31' });
  assert.equal(temporalSpan('{"comment":"unknown"}'), null);
  const types = new Map([[10, 'date'], [11, 'date'], [1, 'freetext']]);
  const element = storyElement({ rec_ID: 5, rec_Title: 'Reign', details: { 1: ['x'], 10: ['1740-10-20'], 11: ['1780-11-29'] } }, types);
  assert.deepEqual(element.time, { start: '1740-10-20', end: '1780-11-29' });
  assert.equal(storyElement({ rec_ID: 6, details: { 1: ['x'] } }, types).time, null);
});

test('the range of the timeline goes to the maps, not back to the timeline; a map registered later gets it', async () => {
  const sync = new SyncEngine();
  const got = [];
  const make = (id, type) => {
    const module = new EventTarget();
    module.id = id;
    module.type = type;
    module.setTimeRange = async (range) => got.push([id, range]);
    sync.register(module);
    return module;
  };
  const timeline = make('timeline', 'timeline');
  make('map', 'map');
  timeline.dispatchEvent(new CustomEvent('timerangechange', { detail: { range: { start: '1600-01-01', end: '1650-01-01' } } }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(got, [['map', { start: '1600-01-01', end: '1650-01-01' }]]);
  make('map2', 'map');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(got.at(-1), ['map2', { start: '1600-01-01', end: '1650-01-01' }]);
});

test('ModuleHandle: timeline range event as ISO timerangechange; setTimeRange only for the map', async () => {
  const api = new EventTarget();
  const timeline = new ModuleHandle({ type: 'timeline', api }).bind();
  let detail = null;
  timeline.addEventListener('timerangechange', (event) => { detail = event.detail; });
  api.dispatchEvent(new CustomEvent('heurist-timeline-range-changed', {
    detail: { start: new Date(Date.UTC(1600, 0, 1)), end: new Date(Date.UTC(1650, 0, 1)), byUser: true }
  }));
  assert.deepEqual(detail, { range: { start: '1600-01-01T00:00:00.000Z', end: '1650-01-01T00:00:00.000Z' }, byUser: true });
  // the period of the central date is the range for the maps
  api.dispatchEvent(new CustomEvent('heurist-timeline-range-changed', {
    detail: { start: '1600-01-01', end: '1650-01-01', filter: { start: '1620-01-01', end: '1629-12-31' } }
  }));
  assert.deepEqual(detail.range, { start: '1620-01-01T00:00:00.000Z', end: '1629-12-31T00:00:00.000Z' });
  assert.equal(await timeline.setTimeRange(detail.range), false);
  let given = null;
  const map = new ModuleHandle({ type: 'map', api: { setTimeFilter: (range, options) => { given = options; return range ? 3 : 0; } } });
  assert.equal(await map.setTimeRange(detail.range), 3);
  assert.deepEqual(given, { source: 'timeline' }, 'offered by the clock button, not applied at once');
});
