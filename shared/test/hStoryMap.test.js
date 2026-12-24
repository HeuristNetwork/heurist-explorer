/**
 * @file hStoryMap.test.js
 * @brief Story map (plan 27q1): the widget with a fake service and map, the service over a fake fetch, the map binding.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from './helpers/fakeDom.js';
import { SINGLE_STORY_ID, featureBounds, normalizeStoryMapSettings, temporalSortValue } from '../src/widgets/storymap/storyMapModel.js';
import { storyTimelineSync } from '../src/widgets/storymap/storyMapTimeline.js';
import { StoryMapBinding } from '../src/widgets/storymap/storyMapBinding.js';
import { StoryMapService, presetFromRecords, storyElement } from '../src/widgets/storymap/storyMapService.js';

const PLACES = new Map([[96, { type: 'Point', coordinates: [13.4, 52.5] }], [74, { type: 'Point', coordinates: [-84.4, 33.7] }]]);

/** A story of person 153 with two events (Berlin, Atlanta). */
function fakeService({ elements = null } = {}) {
  const calls = { stories: [], cards: [] };
  return {
    calls,
    async queryIds(query) { return query === 'one' ? [153] : [153, 151]; },
    async loadStory(settings, id) {
      calls.stories.push(id);
      const list = elements ?? [
        { id: 1, title: 'Birth', rectype: 48, date: 1960, fields: {}, places: { begin: [PLACES.get(96)], transition: [], end: [] }, geo: [] },
        { id: 2, title: 'Visited', rectype: 48, date: 2010, fields: {}, places: { begin: [PLACES.get(74)], transition: [], end: [] }, geo: [] }
      ];
      return { source: { id, title: 'John' }, elements: list, fieldId: (code) => Number(code) };
    },
    async renderCard(template, id) { calls.cards.push(id); return `<h3>card ${id}</h3>`; },
    clearCache() { calls.cleared = true; }
  };
}

/** A map binding that records its calls. */
function fakeBinding() {
  const calls = [];
  return {
    calls,
    map: {},
    async showBackground(background, options = {}) {
      calls.push(['background', background?.mapDocument ?? null]);
      if (options.reload) calls.push(['reload', background?.mapDocument ?? null]);
    },
    async showStory(features) { calls.push(['story', features.length]); },
    async showElement(features, options = {}) {
      calls.push(['element', features.map((feature) => feature.properties.rec_ID)]);
      if (options.animation) calls.push(['animation', options.animation.preset]);
    },
    async setStoryVisible(visible) { calls.push(['visible', visible]); },
    async keepUpTo(ids) { calls.push(['keep', ids]); },
    async clearStory() { calls.push(['clearStory']); },
    async clear() { calls.push(['clear']); }
  };
}

/** A stand-in of HRecordList (the fake DOM can not render its template): records, options, the current record. */
function fakeList() {
  const list = {
    options: null,
    records: [],
    current: [],
    async initialize(context) { this.context = context; this.options = context.options; },
    async applyConfiguration(options) { this.options = { ...this.options, ...options }; },
    async setData({ records }) { this.records = records; },
    setCurrentRecord(id, options = {}) { this.current.push(id); this.currentOptions = options; },
    async content(ids) { return this.context.onRecordContentRequest({ records: ids.map((id) => ({ rec_ID: id })) }); },
    async destroy() { this.destroyed = true; }
  };
  return list;
}

async function mount(options) {
  installFakeDom();
  const { HStoryMap } = await import('../src/widgets/storymap/HStoryMap.js');
  const host = document.createElement('div');
  const lists = [];
  const widget = new HStoryMap().attach(host, { createList: () => { const list = fakeList(); lists.push(list); return list; }, ...options }).render();
  await flush(5);
  return { host, widget, lists };
}

test('HStoryMap: intro message, then the story of the last selected record in an Extended list, the map on its first element', async () => {
  const service = fakeService();
  const binding = fakeBinding();
  const { host, widget, lists } = await mount({ service, binding, settings: { element: { template: 7 },
    presentation: { messages: { intro: { def: 'Pick a person' } } }, map: { background: { mapDocument: 25 } } } });
  assert.equal(widget.message.textContent, 'Pick a person');
  assert.deepEqual(binding.calls[0], ['background', 25]);
  await widget.setSelection([151, 153]);
  assert.deepEqual(service.calls.stories, [153], 'the last selected');
  assert.equal(widget.message.hidden, true);
  const list = lists[0];
  assert.equal(list.options.viewMode, 'big');
  assert.equal(list.options.trackCurrent, true);
  assert.equal(list.options.controls.pagination, false);
  assert.equal(list.options.interaction.selectionEnabled, false);
  assert.deepEqual(list.records.map((record) => [record.rec_ID, record.rec_Title]), [[1, 'Birth'], [2, 'Visited']]);
  assert.equal(widget.current, 0);
  assert.deepEqual(list.current, [1], 'the list shows the first element');
  assert.ok(host.classList.contains('h-storymap-highlight'));
  assert.deepEqual(binding.calls.find((call) => call[0] === 'element'), ['element', [1]]);
  const content = await list.content([2]);
  assert.equal(content.get(2), '<h3>card 2</h3>', 'the element template, loaded by the list');
  // the list reports another current record (scroll, click)
  list.context.onCurrentRecordChange(2, 1);
  assert.equal(widget.current, 1);
  assert.deepEqual(binding.calls.at(-1), ['element', [2]]);
  assert.deepEqual(list.current, [1], 'not sent back to the list');
  await widget.setSelection([153]);
  assert.equal(service.calls.stories.length, 1, 'the same story is not loaded again');
  // Reload the story (2026-12-24): the story and its map document again, the document before the places
  binding.calls.length = 0;
  await widget.refresh({ reloadBackground: true });
  assert.deepEqual(binding.calls.slice(0, 2), [['background', 25], ['reload', 25]]);
  assert.equal(service.calls.stories.length, 2, 'the story is loaded again');
  binding.calls.length = 0;
  await widget.refresh();
  assert.equal(binding.calls.some((call) => call[0] === 'reload'), false, 'a plain refresh keeps the document');
  await widget.destroy();
});

test('HStoryMap: one source record shows its story without a selection; nothing found shows the empty message', async () => {
  const service = fakeService();
  const { widget } = await mount({ service, binding: null, settings: {}, sourceQuery: 'one' });
  await flush(5);
  assert.deepEqual(service.calls.stories, [153]);
  await widget.destroy();

  const empty = fakeService({ elements: [] });
  const second = await mount({ service: empty, settings: { presentation: { messages: { empty: { def: 'No story of {title}' } } } } });
  await second.widget.setSelection([153]);
  assert.equal(second.widget.message.textContent, 'No story of John');
  assert.equal(second.widget.message.hidden, false);
  await second.widget.destroy();
});

test('HStoryMap: tabs with the start info as a tab; the start shows nothing; layout changes without reading again', async () => {
  const service = fakeService();
  const binding = fakeBinding();
  const settings = {
    presentation: { layout: 'tabs', distinct: 'veil' }, start: { mode: 'tab', text: { def: 'Life of {title}' } }, end: { mode: 'footer', text: { def: 'The end' } }
  };
  const { host, widget, lists } = await mount({ service, binding, settings });
  await widget.setSelection([153]);
  await flush(5);
  const list = lists[0];
  assert.deepEqual(widget.items.map((item) => item.kind), ['start', 'element', 'element']);
  assert.deepEqual([list.options.viewMode, list.options.fullNav], ['full', 'tabs']);
  assert.deepEqual(list.records.map((record) => record.rec_Title), ['John', 'Birth', 'Visited']);
  const start = (await list.content([-1])).get(-1);
  assert.equal(start.textContent, 'Life of John');
  assert.equal(widget.footer.textContent, 'The end');
  assert.ok(!host.classList.contains('h-storymap-veil'), 'veil only in Vertical');
  assert.deepEqual(binding.calls.find((call) => call[0] === 'element'), ['element', []], 'start: no places (review 9)');
  assert.deepEqual(binding.calls.find((call) => call[0] === 'visible'), ['visible', false], 'start: no background map');
  assert.deepEqual(binding.calls.find((call) => call[0] === 'keep'), ['keep', []], 'start: no earlier element kept');
  list.context.onCurrentRecordChange(2, 2);
  assert.deepEqual(binding.calls.at(-1), ['element', [2]]);
  assert.deepEqual(binding.calls.at(-2), ['keep', [1]], 'the second element: the first one kept (27q4 §15)');
  assert.deepEqual(binding.calls.at(-3), ['visible', true], 'an element: the background map again');

  await widget.setSettings({ ...settings, presentation: { layout: 'carousel' } });
  assert.equal(service.calls.stories.length, 1, 'a layout is applied to the shown story');
  assert.deepEqual([list.options.viewMode, list.options.fullNav], ['full', 'buttons']);
  assert.equal(widget.items[widget.current].element.id, 2, 'the current element stays (the start is above the list now)');
  await widget.setSettings({ ...settings, story: { order: { by: 'rule' } } });
  assert.equal(service.calls.stories.length, 2, 'a new order reads the story again');
  await widget.destroy();
});

test('service: preset and elements from /records answers; places per role from /map with geo paths', async () => {
  const meta = { fields: { details: [
    { dty_ID: '1', dty_ConceptCode: '2-1' }, { dty_ID: '12', dty_ConceptCode: '2-12' }, { dty_ID: '1180', dty_ConceptCode: '2-1187' },
    { dty_ID: '1200', dty_ConceptCode: '2-1203' }
  ] } };
  const preset = presetFromRecords({ records: [{ rec_ID: '5', rec_Title: 'x', details: { 1: ['Lives'], 12: ['{"t":10}'], 1180: ['{"presentation":{"layout":"tabs"}}'], 1200: ['10822'] } }], meta });
  assert.equal(preset.title, 'Lives');
  assert.deepEqual(preset.query, { t: 10 });
  assert.equal(preset.settings.presentation.layout, 'tabs');
  assert.equal(preset.typeTerm, 10822);
  assert.equal(presetFromRecords({ records: [] }), null);
  const element = storyElement({ rec_ID: '7', rec_Title: 'Birth', rec_RecTypeID: '48', details: { 9: ['1960-09-20'], 134: ['96'] } }, new Map([[9, 'date'], [134, 'resource']]));
  assert.equal(element.date, 1960.092);
  assert.deepEqual(element.fields[134], ['96']);
  assert.deepEqual(element.places, { begin: [], transition: [], end: [] });

  const requests = [];
  const answers = {
    '/records': (params) => (params.get('fields') === '_all'
      ? { records: [{ rec_ID: '2', rec_Title: 'Visited', rec_RecTypeID: '48', details: { 9: ['{"estMinDate":2010}'], 134: ['74'] } },
        { rec_ID: '1', rec_Title: 'Birth', rec_RecTypeID: '48', details: { 9: ['1960'], 134: ['96'] } }],
      meta: { fields: { details: [{ dty_ID: '9', dty_Type: 'date', dty_ConceptCode: '2-9' }, { dty_ID: '134', dty_Type: 'resource', dty_ConceptCode: '2-134' }] } } }
      : { records: [{ rec_ID: '153', rec_Title: 'John' }] }),
    // the features of the elements: rec_ID = the element (top record), one per geometry
    '/map': (params) => (params.get('geofields') === '48:lt134:12:28'
      ? { meta: { records: [{ rec_ID: '96', rec_RecTypeID: '12', rec_Title: 'Berlin' }], paths: { 1: '48:lt134:12' } },
        features: [{ id: '1:1:96:28:1', properties: { rec_ID: '1', _geoRecordID: '96', _geoRecordTypeID: '12', _path: { id: '1', recordIDs: ['1', '96'] } }, geometry: PLACES.get(96) },
        { id: '2:1:74:28:1', properties: { rec_ID: '2' }, geometry: PLACES.get(74) }] }
      : { features: [{ id: '2', properties: { rec_ID: '2' }, geometry: PLACES.get(96) }] })
  };
  const fetchImpl = async (url) => {
    const parsed = new URL(url, 'http://x');
    requests.push(parsed);
    const path = parsed.pathname.replace('/api/db', '');
    return { ok: true, json: async () => answers[path](parsed.searchParams), text: async () => '<p>card</p>' };
  };
  const service = new StoryMapService({ apiBaseUrl: '/api', database: 'db', fetchImpl });
  const settings = normalizeStoryMapSettings({ story: { rule: { query: { t: 48, 'lf:240': [] } }, limit: 50 },
    map: { places: { begin: ['48:lt134:12:28'] } } });
  const story = await service.loadStory(settings, 153);
  assert.deepEqual(story.elements.map((item) => item.id), [1, 2], 'ordered by date');
  assert.equal(story.source.title, 'John');
  assert.deepEqual(story.elements[0].places.begin, [PLACES.get(96)]);
  assert.deepEqual(story.elements[1].places.begin, [PLACES.get(74)]);
  assert.deepEqual(story.elements[0].placeRecords.begin, [{ id: 96, title: 'Berlin', rectype: 12, path: { code: '48:lt134:12', recordIDs: ['1', '96'] } }],
    'the Place holding the geometry and the path to it (27q4 §30)');
  assert.equal(story.elements[1].placeRecords.begin[0].id, 2, 'an own location: the element');
  const map = requests.filter((url) => url.pathname.endsWith('/map'));
  assert.equal(map.length, 1, 'one call per role with fields');
  assert.equal(map[0].searchParams.get('geoOutputMode'), 'features');
  assert.equal(requests.find((url) => url.searchParams.get('fields') === '_all').searchParams.get('limit'), '50');
  assert.equal(story.fieldId('2-134'), 134);

  const own = await service.loadStory(normalizeStoryMapSettings({ story: { rule: { query: { t: 48, 'lf:240': [] } } } }), 153);
  assert.deepEqual(own.elements.find((item) => item.id === 2).geo, [PLACES.get(96)], 'without places: the own geometry');
  assert.equal(await service.renderCard(3, 1), '<p>card</p>');
  await service.renderCard(3, 1);
  assert.equal(requests.filter((url) => url.pathname.endsWith('/execute')).length, 1, 'cards are cached');
});

test('binding: element places and lines as inline GeoJSON layers in the active document, then a flight; background', async () => {
  const calls = [];
  let serial = 0;
  let active = 'dyn';
  let documents = [{ id: 'dyn' }];
  const api = {
    getActiveMapDocument: () => ({ id: active }),
    getMapDocuments: () => documents,
    loadMapDocuments: async () => { calls.push(['list']); documents = [{ id: 'dyn' }, { id: 25 }]; },
    activateMapDocument: async (id) => { calls.push(['activate', id]); active = id; },
    addLayer: async (definition, options) => {
      calls.push(['add', definition.source.type, definition.source.data.features.length, options.documentId]);
      return { id: `l${++serial}` };
    },
    removeLayer: async (id, options) => { calls.push(['remove', id, options.documentId]); },
    flyTo: async (bounds, options) => { calls.push(['fly', bounds, options.duration]); }
  };
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { duration: 900, keep: false } } });
  const line = { type: 'Feature', geometry: { type: 'LineString', coordinates: [[0, 0], [2, 1]] }, properties: { role: 'line' } };
  const place = { type: 'Feature', geometry: { type: 'Point', coordinates: [2, 1] }, properties: { role: 'end' } };
  await binding.showElement([place, line]);
  assert.deepEqual(calls, [['add', 'inline-geojson', 1, 'dyn'], ['add', 'inline-geojson', 1, 'dyn'], ['fly', { west: 0, south: 0, east: 2, north: 1 }, 900]]);
  await binding.showElement([place]);
  assert.deepEqual(calls.slice(3, 5).map((call) => call[0]).sort(), ['remove', 'remove'], 'the layers of the element before go');
  await binding.showStory([place]);
  assert.equal(calls.filter((call) => call[0] === 'add').length, 3, 'map.keep false: no layer of the whole story');
  await binding.showBackground({ mapDocument: 25 });
  assert.deepEqual(calls.filter((call) => call[0] !== 'remove').slice(-2), [['list'], ['activate', 25]], 'listed first, then activated');
  assert.equal(calls.at(-2)[0], 'remove', 'the layers of the story leave the document before');
  calls.length = 0;
  await binding.showBackground({ mapDocument: 25 });
  assert.deepEqual(calls, [], 'active already');
  // Reload the story (2026-12-24): the active document is read again
  api.activateMapDocument = async (id, options) => { calls.push(['activate', id, options?.force]); active = id; };
  await binding.showBackground({ mapDocument: 25 }, { reload: true });
  assert.deepEqual(calls.at(-1), ['activate', 25, true]);
  await binding.showBackground(null);
  await binding.clear();
  const nothing = new StoryMapBinding({ getMap: () => null });
  await nothing.showElement([place]);
});

test('StoryMapBinding: background calls at the same time do not abort each other', async () => {
  const calls = [];
  let active = 'dyn';
  let current = null;
  // as the Map module: a new activation aborts the one that runs
  const api = {
    getActiveMapDocument: () => ({ id: active }),
    getMapDocuments: () => [{ id: 25 }, { id: 26 }],
    activateMapDocument: (id) => {
      calls.push(id);
      current?.reject(new DOMException('aborted', 'AbortError'));
      return new Promise((resolve, reject) => {
        current = { reject, finish: () => { active = id; current = null; resolve(); } };
      });
    }
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  const binding = new StoryMapBinding({ getMap: () => api });
  const same = [binding.showBackground({ mapDocument: 25 }), binding.showBackground({ mapDocument: 25 })];
  await settle();
  assert.deepEqual(calls, [25], 'the same document: activated once');
  current.finish();
  await Promise.all(same);

  calls.length = 0;
  let firstDone = false;
  const first = binding.showBackground({ mapDocument: 26 }).then(() => { firstDone = true; });
  await settle();
  const second = binding.showBackground({ mapDocument: 25 });
  await settle();
  assert.deepEqual(calls, [26, 25], 'another document replaces it, also the one active before');
  assert.equal(firstDone, false, 'the replaced call waits for the new one');
  current.finish();
  await Promise.all([first, second]);
  assert.equal(active, 25);

  api.activateMapDocument = async () => { throw new Error('no access'); };
  await assert.rejects(binding.showBackground({ mapDocument: 26 }), /no access/, 'a real error is given to the caller');
});

test('model helpers: temporal sort values and bounds', () => {
  assert.equal(temporalSortValue('{"estMinDate":2000,"estMaxDate":2001}'), 2000);
  assert.equal(temporalSortValue('1960-09-20'), 1960.092);
  assert.equal(temporalSortValue('1990'), 1990);
  assert.equal(temporalSortValue(''), null);
  assert.equal(temporalSortValue('{bad'), null);
  // stored without estMinDate / estMaxDate (CSV import)
  assert.equal(temporalSortValue('{"timestamp":{"in":"0732","type":"s"},"determination":1}'), 732);
  assert.equal(temporalSortValue('{"start":{"earliest":"0689"},"end":{"latest":"0734"}}'), 689);
  assert.equal(temporalSortValue('{"end":{"latest":"0734"}}'), 734);
  assert.equal(temporalSortValue('{"comment":"unknown"}'), null);
  assert.deepEqual(featureBounds([{ geometry: { type: 'Polygon', coordinates: [[[1, 2], [3, 4], [1, 4]]] } }]), { west: 1, south: 2, east: 3, north: 4 });
  assert.equal(featureBounds([]), null);
});

test('HStoryMap: after a save of an element the story is read again and its current element stays current', async () => {
  const service = fakeService();
  const binding = fakeBinding();
  const edited = [];
  const pages = [];
  const { widget, lists } = await mount({ service, binding, settings: {}, editRecord: async (id, options) => { edited.push(id); pages.push(options?.pageIds); return { saved: true }; } });
  await widget.setSelection([153]);
  lists[0].context.onCurrentRecordChange(2, 1);
  assert.equal(widget.current, 1);
  lists[0].context.onEditRecord(2);
  await flush(10);
  assert.deepEqual(edited, [2]);
  assert.ok(pages[0].length > 1 && pages[0].includes(2) && pages[0].every((id) => id > 0), 'Prev / Next over the elements');
  assert.deepEqual(service.calls.stories, [153, 153], 'read again');
  assert.equal(service.calls.cleared, true);
  assert.equal(widget.current, 1, 'not the first element again');
  assert.deepEqual(lists.at(-1).current.at(-1), 2, 'the list shows the edited element');
  assert.deepEqual(binding.calls.at(-1), ['element', [2]]);
  await widget.destroy();
});

test('HStoryMap: background time filter — an element by its time; start: none; end: the last element (review 9)', async () => {
  const service = fakeService({ elements: [
    { id: 1, title: 'Birth', rectype: 48, date: 850, time: { start: '0850-01-01', end: '0850-12-31' }, fields: {}, places: { begin: [PLACES.get(96)], transition: [], end: [] }, geo: [] },
    { id: 2, title: 'Battle', rectype: 48, date: 955, time: { start: '0955-01-01', end: '0955-12-31' }, fields: {}, places: { begin: [PLACES.get(74)], transition: [], end: [] }, geo: [] }
  ] });
  const binding = fakeBinding();
  const filters = [];
  binding.setTimeFilter = async (range) => { filters.push(range); };
  const { widget, lists } = await mount({ service, binding, settings: { start: { mode: 'inline', text: { def: 'Start' } },
    end: { mode: 'inline', text: { def: 'End' } }, map: { background: { mapDocument: 25, timeFilter: true } } } });
  await widget.setSelection([153]);
  assert.deepEqual(widget.items.map((item) => item.kind), ['start', 'element', 'element', 'end']);
  assert.equal(filters.length, 0, 'start card: no filter (the background map is hidden)');
  lists[0].context.onCurrentRecordChange(1, 1);
  assert.deepEqual(filters.at(-1), { start: '0850-01-01', end: '0850-12-31' }, 'an element: its own time');
  lists[0].context.onCurrentRecordChange(-2, 3);
  assert.deepEqual(filters.at(-1), { start: '0955-01-01', end: '0955-12-31' }, 'end: the time of the last element');
  assert.deepEqual(binding.calls.slice(-4), [['visible', true], ['keep', [1]], ['element', [2]], ['animation', 'none']],
    'end: the last element without animation');
  await widget.destroy();
});

test('HStoryMap toolbar: Go to jumps at once, Add story element with its reason, the new element current (2026-12-10)', async () => {
  const service = fakeService();
  const binding = fakeBinding();
  let reason = '';
  const added = [];
  const { host, widget, lists } = await mount({ service, binding, toolbar: true, settings: {},
    addElement: { check: () => reason, run: async (topic) => { added.push(topic); return { saved: true, recordId: 2 }; } } });
  const add = host.querySelector('.h-storymap-add');
  assert.ok(host.querySelector('.h-storymap-toolbar'), 'the bar');
  assert.equal(add.disabled, true, 'no topic yet');
  await widget.setSelection([153]);
  await flush(5);
  assert.equal(add.disabled, false);
  assert.equal(widget.goTo(2), true);
  assert.deepEqual(lists.at(-1).currentOptions, { scroll: true, instant: true }, 'one jump');
  assert.equal(widget.current, 1);
  assert.equal(widget.goTo(99), false);
  widget.goTo(1);
  await widget._addElement();
  assert.deepEqual(added, [153]);
  assert.equal(widget.items[widget.current].element.id, 2, 'the new element is current');
  reason = 'complex';
  widget._syncToolbar();
  assert.equal(add.disabled, true);
  assert.equal(add.title, 'complex');
});

test('HStoryMap toolbar: Edit places for the current element; after a save that element stays current (plan 27q5)', async () => {
  const service = fakeService();
  const binding = fakeBinding();
  const opened = [];
  const { host, widget } = await mount({ service, binding, toolbar: true, settings: {},
    editPlaces: { run: async (id, story) => { opened.push([id, story.elements.length]); return { saved: true, elementId: id }; } } });
  const button = host.querySelector('.h-storymap-places');
  assert.equal(button.disabled, true, 'no story yet');
  await widget.setSelection([153]);
  await flush(5);
  widget.goTo(2);
  assert.equal(button.disabled, false);
  await widget._editPlaces();
  assert.deepEqual(opened, [[2, 2]]);
  assert.equal(widget.items[widget.current].element.id, 2, 'the element stays current after the story is read again');
});

test('HStoryMap: no toolbar without the option (website)', async () => {
  const { host } = await mount({ service: fakeService(), binding: fakeBinding(), settings: {} });
  assert.equal(host.querySelector('.h-storymap-toolbar'), null);
});

test('HStoryMap Play: the items one after another, the first one again when current; Stop; Go to stops (review 9)', async () => {
  const binding = fakeBinding();
  const { host, widget } = await mount({ service: fakeService(), binding, toolbar: true, playPause: 0,
    settings: { end: { mode: 'inline', text: { def: 'End' } } } });
  await widget.setSelection([153]);
  await flush(5);
  const button = host.querySelector('.h-storymap-play');
  assert.equal(button.disabled, false);
  const shown = [];
  widget.options.onCurrent = (index) => shown.push(index);
  await widget.play();
  assert.deepEqual(shown, [0, 1, 2], 'from the current first element to the end');
  assert.equal(widget.playing, false, 'stops after the last item');
  shown.length = 0;
  await widget.play();
  assert.deepEqual(shown, [0, 1, 2], 'after the last item: from the first one');
  shown.length = 0;
  widget.goTo(2);
  const playing = widget.play();
  assert.equal(widget.playing, true);
  assert.ok(button.querySelector('.fa-stop'), 'the button is Stop');
  widget.stop();
  await playing;
  assert.deepEqual(shown, [1, 2], 'Go to the second element, then Play: the next one; then stopped');
  assert.equal(widget.playing, false);
  await widget.destroy();
});

test('HStoryMap Play: a press anywhere stops it, not the one on Play / Stop; no listener is left (item 25)', async () => {
  const { host, widget } = await mount({ service: fakeService(), binding: fakeBinding(), toolbar: true, playPause: 20, settings: {} });
  await widget.setSelection([153]);
  await flush(5);
  const added = [];
  const original = { add: document.addEventListener, remove: document.removeEventListener };
  document.addEventListener = (type, handler) => { added.push([type, handler]); };
  document.removeEventListener = (type, handler) => { added.splice(added.findIndex((item) => item[1] === handler), 1); };
  try {
    let playing = widget.play();
    assert.deepEqual(added.map(([type]) => type), ['pointerdown']);
    added[0][1]({ target: host.querySelector('.h-storymap-play').querySelector('.fa-stop') });
    assert.equal(widget.playing, true, 'the click of the button itself stops');
    added[0][1]({ target: host });
    assert.equal(widget.playing, false);
    assert.equal(added.length, 0);
    await playing;
    playing = widget.play();
    await playing;
    assert.equal(added.length, 0, 'also after the end of the story');
  } finally {
    Object.assign(document, { addEventListener: original.add, removeEventListener: original.remove });
  }
  await widget.destroy();
});

test('HStoryMap: the trash removes an element; the next one becomes current, start / end are left out (item 25)', async () => {
  let elements = [1, 2, 3].map((id) => ({ id, title: `E${id}`, rectype: 48, date: 1900 + id, fields: {}, places: { begin: [], transition: [], end: [] }, geo: [] }));
  const service = fakeService();
  service.loadStory = async (settings, id) => ({ source: { id, title: 'John' }, elements, fieldId: Number });
  const removed = [];
  let answer = { removed: false };
  const { widget, lists } = await mount({ service, binding: fakeBinding(), settings: {},
    removeElement: async (id) => { removed.push(id); if (answer.removed) elements = elements.filter((item) => item.id !== id); return answer; } });
  await widget.setSelection([153]);
  await flush(5);
  assert.equal(lists.at(-1).options.interaction.deleteEnabled, true);
  widget.goTo(2);
  await widget._removeRecord(2);
  assert.equal(widget.items.length, 3, 'cancelled');
  answer = { removed: true };
  await widget._removeRecord(-1);
  await widget._removeRecord(2);
  assert.deepEqual(removed, [2, 2]);
  assert.deepEqual(widget.items.map((item) => item.element.id), [1, 3]);
  assert.equal(widget.items[widget.current].element.id, 3, 'the next one');
  await widget._removeRecord(1);
  assert.equal(widget.items[widget.current].element.id, 3, 'the current one stays');
  await widget.destroy();
});

test('HStoryMap: an element with Clear previous stories hides the places before it (review 9)', async () => {
  installFakeDom();
  const { keptBefore } = await import('../src/widgets/storymap/HStoryMap.js');
  const elements = [{ id: 1, map: {} }, { id: 2, map: {} }, { id: 3, map: { clearPrevious: true } }, { id: 4, map: {} }, { id: 5 }];
  assert.deepEqual(keptBefore(elements, elements[1]), [1]);
  assert.deepEqual(keptBefore(elements, elements[2]), [], 'the element that clears: none before it');
  assert.deepEqual(keptBefore(elements, elements[4]), [3, 4], 'from the element that clears');
});

test('binding: setStoryVisible hides the visible map layer records and shows only those again (review 9)', async () => {
  const visibility = [];
  const api = {
    getLayers: () => [
      { id: 'a', recordId: 11, visible: true }, { id: 'b', recordId: 12, visible: false }, { id: 'result', recordId: null, visible: true }
    ],
    setLayerVisibility: async (id, visible) => { visibility.push([id, visible]); }
  };
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { keep: 'past' } } });
  await binding.setStoryVisible(true);
  assert.deepEqual(visibility, [], 'shown already');
  await binding.setStoryVisible(false);
  await binding.setStoryVisible(false);
  assert.deepEqual(visibility, [['a', false]], 'the visible layer of a map layer record, once');
  await binding.setStoryVisible(true);
  assert.deepEqual(visibility.at(-1), ['a', true]);
  await binding.setStoryVisible(false);
  await binding.clear();
  assert.deepEqual(visibility.at(-1), ['a', true], 'clear shows them again');
});

test('single story (item 20): shown at once by its query, no introduction, the selection does not change it', async () => {
  const service = fakeService();
  const asked = [];
  const load = service.loadStory;
  service.loadStory = async (settings, id, options) => {
    asked.push(options);
    return { ...(await load.call(service, settings, id)), source: { id, title: options.title } };
  };
  const { widget } = await mount({ service, binding: fakeBinding(), settings: { story: { single: true } }, sourceQuery: 't:48', title: 'War' });
  assert.deepEqual(service.calls.stories, [SINGLE_STORY_ID]);
  assert.deepEqual(asked[0], { query: 't:48', title: 'War' });
  assert.equal(widget.message.hidden, true);
  await widget.setSelection([151]);
  assert.equal(service.calls.stories.length, 1);
  await widget.setSettings({ story: { single: true } }, { sourceQuery: 't:48 f:1:a' });
  assert.equal(asked.at(-1).query, 't:48 f:1:a');
  await widget.setSettings({ story: { single: true } }, { sourceQuery: null });
  assert.equal(widget.story, null);
  assert.equal(widget.message.hidden, true);
});

test('single story: loadStory runs the query only, no topic record', async () => {
  const asked = [];
  const service = new StoryMapService({ apiBaseUrl: '/api', database: 'x', fetchImpl: async (url) => {
    const params = new URL(url, 'http://localhost').searchParams;
    asked.push(params.get('q'));
    const records = params.get('fields') ? [{ rec_ID: 5, rec_Title: 'B', details: {} }, { rec_ID: 4, rec_Title: 'A', details: {} }] : [];
    return { ok: true, json: async () => ({ records, features: [] }) };
  } });
  const story = await service.loadStory(normalizeStoryMapSettings({ story: { single: true, order: { by: 'rule' } } }), SINGLE_STORY_ID,
    { query: [{ t: '48' }], title: 'War' });
  assert.deepEqual(story.source, { id: SINGLE_STORY_ID, title: 'War' });
  assert.deepEqual(story.elements.map((item) => item.id), [5, 4]);
  assert.deepEqual(asked, ['[{"t":"48"}]', 'ids:5,4']);
});

test('timeline: other elements of the same story are sent again', () => {
  const queries = [];
  const sync = storyTimelineSync(() => ({ setQuery: (query) => queries.push(query), clearSelection() {} }));
  const story = (...ids) => ({ source: { id: SINGLE_STORY_ID }, elements: ids.map((id) => ({ id })) });
  sync.sync(story(1, 2));
  sync.sync(story(2, 1));
  sync.sync(story(1, 3));
  assert.deepEqual(queries, [[{ ids: '1,2' }], [{ ids: '1,3' }]]);
});

test('background of the topic (item 19b): the linked map document, else the common one, before the places', async () => {
  const service = fakeService();
  const load = service.loadStory;
  service.loadStory = async (settings, id) => ({ ...(await load.call(service, settings, id)), mapDocument: id === 153 ? 31 : null });
  const binding = fakeBinding();
  const { widget } = await mount({ service, binding, settings: { map: { background: { mapDocument: 25, fromTopic: true } } } });
  const shown = () => binding.calls.filter((call) => call[0] === 'background').map((call) => call[1]);
  assert.deepEqual(shown(), [25], 'no topic: the common one');
  await widget.setSelection([153]);
  assert.deepEqual(shown(), [25, 31]);
  const order = binding.calls.map((call) => call[0]);
  assert.ok(order.lastIndexOf('background') < order.indexOf('element'));
  await widget.setSelection([151]);
  assert.deepEqual(shown(), [25, 31, 25]);
});

test('topicMapDocument: the map documents connected to the topic, the lowest id', async () => {
  const service = new StoryMapService({ apiBaseUrl: '/api', database: 'x', fetchImpl: async () => ({ ok: true, json: async () => ({ ids: [31, 12] }) }) });
  let asked = null;
  const ids = service.queryIds.bind(service);
  service.queryIds = (query, limit) => { asked = query; return ids(query, limit); };
  assert.equal(await service.topicMapDocument(153), 12);
  assert.deepEqual(asked, [{ t: '3-1019' }, { connected: [{ ids: '153' }] }]);
});

test('binding: no map document, or not found: the map documents are switched off; on again without a story', async () => {
  let active = 31;
  let hidden = false;
  const added = [];
  const api = {
    getActiveMapDocument: () => ({ id: active }),
    getMapDocuments: () => [{ id: 31 }, { id: 32 }],
    activateMapDocument: async (id) => { active = id; hidden = false; },
    setMapDocumentHidden: async (value) => { hidden = value; },
    addLayer: async (definition, options) => { added.push(options.documentId); return { id: 'l' }; },
    removeLayer: async () => {}
  };
  const binding = new StoryMapBinding({ getMap: () => api });
  await binding.showBackground(null, { story: false });
  assert.equal(hidden, false, 'no story: the map stays as it is');
  await binding.showBackground(null);
  assert.equal(hidden, true);
  await binding.showBackground({ mapDocument: 31 });
  assert.equal(hidden, false, 'the active document is on again');
  await binding.showBackground({ mapDocument: 99 });
  assert.equal(hidden, true, 'not found');
  await binding._add(api, 'a', {}, {});
  assert.deepEqual(added, [31], 'the places go into the active document');
  await binding.showBackground({ mapDocument: 32 });
  assert.deepEqual([active, hidden], [32, false]);
  await binding.showBackground(null);
  await binding.clear();
  assert.equal(hidden, false, 'Close and clear');
});
