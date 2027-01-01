/**
 * Page sync (plan 27l §2, §12): records by origin (Saved filter links, Filter widgets, other modules), the latest search
 * of the origins a module takes, modules mounted later, loops; selection and map document between the modules that
 * share the selection; the request monitor of the page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { PageSync, instanceLinks } = await import('../src/PageSync.js');
const { RequestMonitor } = await import('#shared/api');

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A module public API that records the calls and can send its public events. */
function fakeApi(type, calls) {
  const events = new EventTarget();
  return {
    events,
    addEventListener: (...args) => events.addEventListener(...args),
    removeEventListener: (...args) => events.removeEventListener(...args),
    setDataSource: async (source) => calls.push([type, 'records', source.request.q.t]),
    setDynamicDataSources: async ({ currentDataSource }) => calls.push([type, 'records', currentDataSource.request.q.t]),
    getDynamicDocument: () => ({ id: `${type}-dyn` }),
    activateMapDocument: async (id) => calls.push([type, 'document', id]),
    setSelection: async (ids) => calls.push([type, 'selection', ids])
  };
}

const request = (t) => ({ dataSource: { reference: { type: 'source', id: 4 }, title: 'People', request: { q: { t } } },
  raw: {}, values: {}, missing: [] });
const records = (calls) => calls.filter(([, kind]) => kind === 'records');

test('instanceLinks: the default sources (links and every Filter widget), own query, an older sync, Record View, Explorer', () => {
  const instances = { f1: { kind: 'widget', type: 'filter' }, m1: { kind: 'widget', type: 'menu' } };
  assert.deepEqual(instanceLinks({ type: 'data' }, instances), { from: ['links', 'filter:f1'], selection: true, own: null, select: {} });
  assert.deepEqual(instanceLinks({ type: 'map', records: { from: ['own', 'module:d1'] }, selection: false, dataSource: { source: 3 } }),
    { from: ['own', 'module:d1'], selection: false, own: { source: 3 }, select: {} });
  assert.deepEqual(instanceLinks({ type: 'data', sync: 'selection', dataSource: { source: 3 } }).from, ['own'], 'sync of round 1');
  assert.equal(instanceLinks({ type: 'data', sync: 'none' }).selection, false);
  assert.deepEqual(instanceLinks({ type: 'recordview', dataSource: { record: 5 } }), { from: ['own'], selection: false, own: { record: 5 }, select: {} });
  assert.deepEqual(instanceLinks({ type: 'recordview' }), { from: [], selection: true, own: null, select: {} });
  assert.deepEqual(instanceLinks({ type: 'explorer', records: { from: ['links', 'filter:f1'] } }), { from: ['links'], selection: false, own: null, select: {} });
});

test('a search goes to the modules that take its origin; Explorer takes Saved filter links with the whole request', async () => {
  const sync = new PageSync();
  const calls = [];
  sync.register('d1', 'data', fakeApi('data', calls), { from: ['links', 'filter:f1'] });
  sync.register('d2', 'data', fakeApi('fixed', calls), { from: ['own'] });
  sync.register('m1', 'map', fakeApi('map', calls), { from: ['filter:f1'] });
  const pages = [];
  sync.register('x1', 'explorer', { applyPageRequest: (value) => pages.push(value) }, { from: ['own', 'links'] });
  const given = request('10');
  await sync.setRequest(given, { origin: 'links' });
  assert.deepEqual(records(calls), [['data', 'records', '10']]);
  assert.equal(pages[0], given);
  calls.length = 0;
  await sync.setRequest(request('11'), { origin: 'filter:f1' });
  assert.deepEqual(records(calls), [['data', 'records', '11'], ['map', 'records', '11']]);
  assert.deepEqual(calls.find(([type, kind]) => type === 'map' && kind === 'document'), ['map', 'document', 'map-dyn']);
  assert.equal(pages.length, 1, 'Explorer does not take a Filter widget');
  assert.equal(sync.dataSource.request.q.t, '11');
  // Explorer with its own filters only (phase E2): no Saved filter links
  const own = [];
  sync.register('x2', 'explorer', { applyPageRequest: (value) => own.push(value) }, { from: ['own'] });
  await sync.setRequest(request('12'), { origin: 'links' });
  assert.equal(own.length, 0);
  assert.equal(pages.length, 2);
});

test('a module follows another module: its start and every search it takes; a loop stops', async () => {
  const sync = new PageSync();
  const calls = [];
  // the map follows the data module, which has its own query and takes the Filter widget
  sync.register('m1', 'map', fakeApi('map', calls), { from: ['module:d1'] });
  sync.register('d1', 'data', fakeApi('data', calls), { from: ['own', 'filter:f1'] }, request('20'));
  await tick();
  assert.deepEqual(records(calls), [['map', 'records', '20']], 'the own query of d1');
  calls.length = 0;
  await sync.setRequest(request('21'), { origin: 'filter:f1' });
  assert.deepEqual(records(calls), [['data', 'records', '21'], ['map', 'records', '21']]);
  // a module mounted later starts with the newest search of its origins; registered after it was sent: given then
  assert.equal(sync.latest(['module:d1']).dataSource.request.q.t, '21');
  calls.length = 0;
  sync.register('g1', 'graph', fakeApi('late', calls), { from: ['module:d1'] });
  await tick();
  assert.deepEqual(records(calls), [['late', 'records', '21']]);
  calls.length = 0;
  const started = sync.latest(['module:d1']);
  sync.register('g2', 'graph', fakeApi('started', calls), { from: ['module:d1'] }, started);
  await tick();
  assert.deepEqual(records(calls), [], 'it started with it');
  assert.equal(sync.latest(['links']), null);
  // A from B and B from A
  const loop = new PageSync();
  const seen = [];
  loop.register('a', 'data', fakeApi('a', seen), { from: ['module:b', 'links'] });
  loop.register('b', 'data', fakeApi('b', seen), { from: ['module:a'] });
  await loop.setRequest(request('30'), { origin: 'links' });
  assert.deepEqual(records(seen), [['a', 'records', '30'], ['b', 'records', '30']]);
});

test('selection goes only between the modules that share it', async () => {
  const sync = new PageSync();
  const calls = [];
  const data = fakeApi('data', calls);
  sync.register('d1', 'data', data, { from: ['links'] });
  sync.register('d2', 'data', fakeApi('fixed', calls), { from: ['own'], selection: true });
  sync.register('m1', 'map', fakeApi('map', calls), { from: ['links'] });
  sync.register('n1', 'graph', fakeApi('alone', calls), { from: ['own'], selection: false });
  data.events.dispatchEvent(new CustomEvent('heurist-data-selection-changed', { detail: { selection: [7, 8] } }));
  await tick();
  assert.deepEqual(calls, [['fixed', 'selection', [7, 8]], ['map', 'selection', [7, 8]]]);
});

test('map document of Map goes to Timeline; a module mounted later gets the selection; unregister stops it', async () => {
  const sync = new PageSync();
  const calls = [];
  const map = fakeApi('map', calls);
  sync.register('m1', 'map', map, { from: ['links'] });
  sync.register('t1', 'timeline', fakeApi('timeline', calls), { from: ['links'] });
  map.events.dispatchEvent(new CustomEvent('heurist-map-document-activated', { detail: { document: { id: 33, active: true } } }));
  await tick();
  assert.deepEqual(calls, [['timeline', 'document', '33']]);
  calls.length = 0;
  const data = fakeApi('data', calls);
  sync.register('d1', 'data', data, { from: ['links'] });
  data.events.dispatchEvent(new CustomEvent('heurist-data-selection-changed', { detail: { selection: [5] } }));
  await tick();
  calls.length = 0;
  sync.register('d2', 'data', fakeApi('late', calls), { from: ['links'] });
  assert.deepEqual(calls, [['late', 'selection', [5]]]);

  sync.unregister('d1');
  calls.length = 0;
  data.events.dispatchEvent(new CustomEvent('heurist-data-selection-changed', { detail: { selection: [6] } }));
  await tick();
  assert.deepEqual(calls, []);
  assert.equal(sync.register('w', 'menu', {}), null);
});

test('a module that fails does not stop the others', async () => {
  const sync = new PageSync();
  const calls = [];
  const warn = console.warn;
  console.warn = () => {};
  try {
    sync.register('g1', 'graph', { setDataSource: async () => { throw new Error('Server error'); } }, { from: ['links'] });
    sync.register('d1', 'data', fakeApi('data', calls), { from: ['links'] });
    await sync.setRequest(request('12'));
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(records(calls), [['data', 'records', '12']]);
});

test('the requests of the modules report to the page monitor: stopAll stops them', () => {
  const sync = new PageSync();
  const child = new RequestMonitor({ source: 'data' });
  sync.bridge().registerRequestMonitor(child);
  let aborted = 0;
  child.abortAll = () => { aborted += 1; return ['r1']; };
  sync.stopAll();
  assert.equal(aborted, 1);
});

test('Show data (plan 27l1): only a module that others take from gets it; its data goes to them, not back to it', async () => {
  const instances = {
    m1: { kind: 'module', type: 'map' },
    d1: { kind: 'module', type: 'data', records: { from: ['links', 'module:m1'] } },
    d2: { kind: 'module', type: 'data' }
  };
  const sync = new PageSync();
  assert.equal(sync.bridge('d2', instances).showDatasource, undefined, 'nobody takes from d2');
  const bridge = sync.bridge('m1', instances);
  assert.equal(bridge.pageDataset, true);
  assert.equal(typeof bridge.registerRequestMonitor, 'function');
  const calls = [];
  sync.register('m1', 'map', fakeApi('map', calls), instanceLinks(instances.m1, instances));
  sync.register('d1', 'data', fakeApi('data', calls), instanceLinks(instances.d1, instances));
  sync.register('d2', 'data', fakeApi('other', calls), instanceLinks(instances.d2, instances));
  assert.equal(await bridge.showDatasource({ reference: { type: 'query' }, title: 'Layer', request: { q: { t: '40' } } }), true);
  assert.deepEqual(records(calls), [['data', 'records', '40']]);
  assert.equal(await bridge.showDatasource({ title: 'nothing' }), false);
});

test('On selection (plan 27l1): a query with $SELECTED$ and expansion rules; empty selection keeps the records', async () => {
  const instances = {
    d1: { kind: 'module', type: 'data', selection: false },
    d2: { kind: 'module', type: 'data', selection: false, records: { from: ['select:d1'], select: { d1: { query: [{ t: '10' }, { 'lf:15': { ids: '$SELECTED$' } }] } } } },
    g1: { kind: 'module', type: 'graph', selection: false, records: { from: ['select:d1'], select: { d1: { rules: [{ query: { t: '5', 'lt:15': [] }, levels: [] }], level: 1 } } } },
    m1: { kind: 'module', type: 'map', selection: false, records: { from: ['module:d2'] } }
  };
  const sync = new PageSync({ selectDelay: 0 });
  const queries = [];
  const api = (type) => ({ ...fakeApi(type, []), setDataSource: async (source) => queries.push([type, source.request.q]),
    setDynamicDataSources: async ({ currentDataSource }) => queries.push([type, currentDataSource.request.q]) });
  const source = api('source');
  for (const id of ['d1', 'd2', 'g1', 'm1']) sync.register(id, instances[id].type, id === 'd1' ? source : api(id), instanceLinks(instances[id], instances));
  source.events.dispatchEvent(new CustomEvent('heurist-data-selection-changed', { detail: { selection: [7, 8] } }));
  await tick();
  await tick();
  assert.deepEqual(queries.find(([type]) => type === 'd2'), ['d2', [{ t: '10' }, { 'lf:15': { ids: '7,8' } }]]);
  assert.deepEqual(queries.find(([type]) => type === 'g1'), ['g1', { t: '5', 'lt:15': [{ all: { ids: [7, 8] } }] }]);
  assert.ok(queries.some(([type]) => type === 'm1'), 'd2 sends its records on');
  queries.length = 0;
  source.events.dispatchEvent(new CustomEvent('heurist-data-selection-changed', { detail: { selection: [] } }));
  await tick();
  assert.deepEqual(queries, [], 'the targets keep their last records');
  // a target mounted later runs the last selection
  sync.register('d3', 'data', api('late'), instanceLinks({ type: 'data', records: { from: ['select:d1'], select: { d1: { query: [{ ids: '$SELECTED$' }] } } } }));
  await tick();
  assert.deepEqual(queries, [['late', [{ ids: '7,8' }]]]);
});

test('On selection: a selection shared by the group runs the targets of every module in it; the delay keeps the last', async () => {
  const sync = new PageSync({ selectDelay: 5 });
  const queries = [];
  const map = fakeApi('map', []);
  sync.register('m1', 'map', map, { from: ['links'] });
  sync.register('d1', 'data', fakeApi('d1', []), { from: ['links'] });
  sync.register('d2', 'data', { ...fakeApi('d2', []), setDataSource: async (s) => queries.push(s.request.q) },
    { from: ['select:d1'], selection: false, select: { d1: { query: [{ ids: '$SELECTED$' }] } } });
  map.events.dispatchEvent(new CustomEvent('heurist-map-selection-changed', { detail: { selection: [1] } }));
  map.events.dispatchEvent(new CustomEvent('heurist-map-selection-changed', { detail: { selection: [2] } }));
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(queries, [[{ ids: '2' }]]);
});

test('On selection: a selection made in another module counts only with the records of the source (plan 44 review 5)', async () => {
  const asked = [];
  const sync = new PageSync({ selectDelay: 0, matching: async (request, ids) => {
    asked.push([request.q, ids]);
    return ids.filter((id) => id < 10);
  } });
  const queries = [];
  const graph = fakeApi('graph', []);
  // persons 1-9, only 1 and 2 on the page
  const persons = { ...fakeApi('persons', []), shownRecords: (ids) => ids.filter((id) => id < 3),
    getState: () => ({ dataSource: { request: { q: 't:10' } } }) };
  const events = { ...fakeApi('events', []), setDataSource: async (s) => queries.push(s.request.q) };
  const links = { from: ['select:d1'], select: { d1: { query: [{ ids: '$SELECTED$' }] } } };
  sync.register('g1', 'graph', graph, { from: ['links'] });
  sync.register('d1', 'data', persons, { from: ['links'] });
  sync.register('d2', 'data', events, links);
  const select = async (...selection) => {
    graph.events.dispatchEvent(new CustomEvent('heurist-graph-selection-changed', { detail: { selection } }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  };
  await select(1);
  assert.deepEqual(queries, [[{ ids: '1' }]]);
  assert.deepEqual(asked, [], 'on the page: no request');
  await select(50);
  assert.deepEqual(queries, [[{ ids: '1' }]], 'not a person: the events stay');
  await select(5);
  assert.deepEqual(queries[1], [{ ids: '5' }], 'a person of another page of the list');
  assert.deepEqual(asked, [['t:10', [50]], ['t:10', [5]]]);
  await select(2, 50);
  assert.deepEqual(queries[2], [{ ids: '2' }], 'only the person of both');
  // the graph as source has what it shows
  const nodes = { ...fakeApi('g2', []), shownRecords: () => [] };
  sync.register('g2', 'graph', nodes, { from: ['links'] });
  sync.register('d3', 'data', { ...fakeApi('d3', []), setDataSource: async (s) => queries.push(s.request.q) },
    { from: ['select:g2'], selection: false, select: { g2: { query: [{ ids: '$SELECTED$' }] } } });
  queries.length = 0;
  await select(3);
  assert.deepEqual(queries, [[{ ids: '3' }]], 'only d2');
});

test('On selection: a target that shares the selection with its source does not run on its own selection (27l1 §10)', async () => {
  const sync = new PageSync({ selectDelay: 0 });
  const queries = [];
  const parent = fakeApi('d1', []);
  const child = { ...fakeApi('d2', []), setDataSource: async (s) => queries.push(s.request.q) };
  sync.register('d1', 'data', parent, { from: ['links'] });
  sync.register('d2', 'data', child, { from: ['select:d1'], select: { d1: { query: [{ ids: '$SELECTED$' }] } } });
  child.events.dispatchEvent(new CustomEvent('heurist-data-selection-changed', { detail: { selection: [5] } }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(queries, [], 'its own selection');
  parent.events.dispatchEvent(new CustomEvent('heurist-data-selection-changed', { detail: { selection: [3] } }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(queries, [[{ ids: '3' }]], 'the selection of the source');
});

test('story map: the topic follows the selection made in its module, of any module, or of none (27l1 §11)', async () => {
  const sync = new PageSync({ selectDelay: 0 });
  const calls = [];
  const d1 = fakeApi('d1', []);
  const d2 = fakeApi('d2', []);
  sync.register('d1', 'data', d1, { from: ['links'] });
  sync.register('d2', 'data', d2, { from: ['links'] });
  const story = (name) => ({ setSelection: async (ids) => calls.push([name, ids]) });
  sync.register('s1', 'storymap', story('one'), instanceLinks({ type: 'storymap', kind: 'widget', settings: { topicFrom: 'd1' } }));
  sync.register('s2', 'storymap', story('any'), instanceLinks({ type: 'storymap', kind: 'widget', settings: { topicFrom: 'any' } }));
  sync.register('s3', 'storymap', story('none'), instanceLinks({ type: 'storymap', kind: 'widget', settings: {} }));
  d2.events.dispatchEvent(new CustomEvent('heurist-data-selection-changed', { detail: { selection: [4] } }));
  await tick();
  assert.deepEqual(calls, [['any', [4]]], 'a selection in another module (shared with d1) does not count');
  calls.length = 0;
  d1.events.dispatchEvent(new CustomEvent('heurist-data-selection-changed', { detail: { selection: [7] } }));
  await tick();
  assert.deepEqual(calls.sort(), [['any', [7]], ['one', [7]]]);
  calls.length = 0;
  sync.register('s4', 'storymap', story('late'), { from: [], topicFrom: 'd1' });
  await tick();
  assert.deepEqual(calls, [['late', [7]]], 'mounted later: the last selection in its module');
});

/** A Map / Timeline API that shows a map document and tells it. */
function documentApi(type, calls, document, layers = []) {
  const api = fakeApi(type, calls);
  let active = document;
  return {
    ...api,
    getActiveMapDocument: () => (active === 'dynamic' ? { id: `${type}-dyn`, persistent: false } : { id: active }),
    getDynamicDocument: () => ({ id: `${type}-dyn` }),
    getLayers: () => layers,
    activateMapDocument: async (id) => {
      active = id === `${type}-dyn` ? 'dynamic' : id;
      calls.push([type, 'document', String(active)]);
      api.events.dispatchEvent(new CustomEvent(`heurist-${type}-document-activated`, {
        detail: { document: active === 'dynamic' ? { id, persistent: false, active: true } : { id: active, active: true } }
      }));
    }
  };
}

test('map document of the page (plan 44): the map decides at the start, without a shared selection; own document of a timeline', async () => {
  const sync = new PageSync();
  const calls = [];
  const links = { from: [], selection: false };
  // the timeline first, then the map; a timeline mounted later
  sync.register('t1', 'timeline', documentApi('timeline', calls, 'dynamic'), links);
  const map = documentApi('map', calls, 25);
  sync.register('m1', 'map', map, links);
  await tick();
  assert.deepEqual(calls, [['timeline', 'document', '25']]);
  calls.length = 0;
  sync.register('t2', 'timeline', documentApi('timeline', calls, 'dynamic'), links);
  await tick();
  assert.deepEqual(calls, [['timeline', 'document', '25']]);
  // one with records of its own keeps them at the start; one with its own document neither takes nor gives
  calls.length = 0;
  sync.register('t3', 'timeline', documentApi('own', calls, 'dynamic', [{ id: 'current-results' }]), links);
  const alone = documentApi('timeline', [], 7);
  sync.register('t4', 'timeline', alone, instanceLinks({ type: 'timeline', records: { from: [] }, selection: false,
    settings: { options: { mapDocuments: { syncWithMap: false } } } }));
  sync.register('m2', 'map', documentApi('map2', calls, 30), links);
  await tick();
  assert.deepEqual(calls, []);
  await alone.activateMapDocument(8);
  await tick();
  assert.deepEqual(calls, []);
  await map.activateMapDocument(26);
  await tick();
  assert.deepEqual(calls.map(([type, , id]) => `${type} ${id}`), ['map 26', 'timeline 26', 'timeline 26', 'own 26'], 'not the other map');
});

test('resultOverlay (plan 44): a search does not replace the map document, also not by the other module', async () => {
  const sync = new PageSync();
  const calls = [];
  const over = instanceLinks({ type: 'map', records: { from: ['links'] }, settings: { options: { mapDocuments: { resultOverlay: true } } } });
  assert.equal(over.resultOverlay, true);
  sync.register('m1', 'map', documentApi('map', calls, 25), over);
  sync.register('t1', 'timeline', documentApi('timeline', calls, 25), { from: ['links'] });
  await tick();
  calls.length = 0;
  await sync.setRequest(request('10'));
  await tick();
  assert.deepEqual(calls.filter(([type]) => type === 'map'), [['map', 'records', '10']]);
  assert.deepEqual(calls.filter(([type]) => type === 'timeline'), [['timeline', 'document', 'dynamic'], ['timeline', 'records', '10']]);
});

test('a search for the map and the timeline: each one shows its result itself, no second document change (plan 44)', async () => {
  const sync = new PageSync();
  const calls = [];
  sync.register('m1', 'map', documentApi('map', calls, 25), { from: ['links'] });
  sync.register('t1', 'timeline', documentApi('timeline', calls, 25), { from: ['links'] });
  await tick();
  calls.length = 0;
  await sync.setRequest(request('10'));
  await tick();
  const documents = calls.filter(([, what]) => what === 'document');
  assert.deepEqual(documents.map(([type]) => type).sort(), ['map', 'timeline'], 'one change each');
});

test('a default document with Workspace/Filtered Result off: a search does not change it (2027-01-01)', async () => {
  const settings = (documents, showCurrentDocument = false) => ({ options: { ui: { showCurrentDocument }, mapDocuments: documents } });
  const timeline = (documents, current) => ({ type: 'timeline', records: { from: ['links'] }, settings: settings(documents, current) });
  const own = instanceLinks(timeline({ initiallyActive: '25', syncWithMap: false }));
  assert.equal(own.keepDocument, true);
  // the result can be chosen in the list, no default document, or the document of the map: as before
  assert.equal(instanceLinks(timeline({ initiallyActive: '25', syncWithMap: false }, true)).keepDocument, undefined);
  assert.equal(instanceLinks(timeline({ initiallyActive: null, syncWithMap: false })).keepDocument, undefined);
  assert.equal(instanceLinks(timeline({ initiallyActive: '25', syncWithMap: true })).keepDocument, undefined);
  assert.equal(instanceLinks({ type: 'map', settings: settings({ initiallyActive: 25 }) }).keepDocument, true);

  const sync = new PageSync();
  const calls = [];
  sync.register('m1', 'map', documentApi('map', calls, 25), { from: ['links'] });
  sync.register('t1', 'timeline', documentApi('timeline', calls, 25), own);
  await tick();
  calls.length = 0;
  await sync.setRequest(request('10'));
  await tick();
  assert.deepEqual(calls.filter(([type]) => type === 'timeline'), [['timeline', 'records', '10']]);
  assert.deepEqual(calls.filter(([type]) => type === 'map'), [['map', 'document', 'dynamic'], ['map', 'records', '10']]);
});
