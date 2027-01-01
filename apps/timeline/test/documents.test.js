/**
 * @file documents.test.js
 * @brief Verifies TimelineDocumentApplication's MapDocument/DataSource band management.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-timeline
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { TimelineDocumentApplication } from '../src/core/TimelineDocumentApplication.js';

const source = (id, q = `t:${id}`, profile = {}) => ({ reference: { key: `source:${id}`, type: 'source', id }, title: `Source ${id}`, request: { q }, presentation: { timeline: profile } });
const response = { records: [{ rec_ID: 1, rec_Title: 'Dated record', when: [['1990', '', '', '1990', '', 0, 0, 1, 9]] }] };
function fixture() {
  const calls = [], renders = [], shown = [];
  const app = new TimelineDocumentApplication({ container: {}, config: { settings: {}, source: {}, explorerHost: true },
    host: { supportsEditing: () => true, bridge: { showDatasource: (value) => shown.push(value) } },
    engine: { setData: async (data) => renders.push(data), setSelection: async () => {}, scrollToBand: (id) => calls.push(['scroll', id]) },
    provider: { load: async (band) => { calls.push(band.query); return response; } },
    apiClient: { get: async (url) => {
      if (url.includes('/document/')) return { format: 'heurist-map-document', version: 1, title: 'Document', layers: [{ id: 10 }, { id: 11 }] };
      return { format: 'heurist-map-layer', version: 1, id: Number(url.split('/').at(-1)), title: 'Layer',
        source: url.endsWith('/11') ? { type: 'tile' } : { type: 'heurist-query', query: 't:10' } };
    } }
  });
  return { app, calls, renders, shown };
}

test('Workspace selection preserves current result and hidden bands defer loading', async () => {
  const { app, calls, renders } = fixture();
  await app.setDynamicDataSources({ currentDataSource: source(1), workspaceDataSources: [source(2)] });
  assert.deepEqual(calls, ['t:1', 't:2']);
  assert.equal(app.getLayers()[0].id, 'current-results');
  await app.setDynamicDataSources({ currentDataSource: source(2) });
  assert.equal(app.currentDataSource.reference.id, 1);
  assert.equal(app.getLayers()[1].activeDataSource, true);
  assert.equal(calls.length, 2);
  await app.setLayerVisibility('current-results', false);
  await app.setDynamicDataSources({ currentDataSource: source(3) });
  assert.equal(calls.length, 2);
  await app.setLayerVisibility('current-results', true);
  assert.equal(calls.at(-1), 't:3');
  assert.equal(renders.at(-1).fit, false);
});

test('ordinary documents replace bands, suppress unsupported sources and retain pending results', async () => {
  const { app, calls } = fixture();
  await app.setDynamicDataSources({ currentDataSource: source(1) });
  await app.activateMapDocument(5);
  assert.equal(app.contexts.length, 1);
  assert.equal(app.getLayers()[0].recordId, 10);
  const count = calls.length;
  const own = app.contexts[0].options.dataSource;
  await app.setDynamicDataSources({ currentDataSource: own });
  assert.equal(app.getLayers()[0].activeDataSource, true);
  assert.equal(app.currentDataSource.reference.id, 1);
  await app.setDynamicDataSources({ currentDataSource: source(3) });
  assert.equal(calls.length, count);
  assert.equal(app.activeDocumentId, '5');
  await app.activateMapDocument('dynamic');
  assert.equal(calls.at(-1), 't:3');
});

test('Show Data preserves layers, selects and scrolls the visible band', async () => {
  const { app, calls, shown } = fixture();
  await app.setDynamicDataSources({ currentDataSource: source(1), workspaceDataSources: [source(2)] });
  const id = app.getLayers()[1].id;
  await app.showLayerDataSource(id);
  assert.equal(app.currentDataSource.reference.id, 1);
  assert.deepEqual(calls.at(-1), ['scroll', id]);
  assert.equal(shown[0].reference.id, 2);
  await app.setLayerVisibility(id, false);
  const count = calls.length;
  await app.showLayerDataSource(id);
  assert.equal(calls.length, count);
});

test('band errors and empty results are distinct, and stale requests cannot attach', async () => {
  const { app } = fixture();
  let resolve;
  app.provider.load = () => new Promise((done) => { resolve = done; });
  const slow = app.setDynamicDataSources({ currentDataSource: source(1) });
  await new Promise((done) => setImmediate(done));
  app.provider.load = async () => ({ records: [] });
  await app.setDynamicDataSources({ currentDataSource: source(2) });
  resolve(response);
  await slow;
  assert.equal(app.getLayers()[0].count, 0);
  assert.equal(app.getLayers()[0].loadState, 'loaded');
  app.provider.load = async () => { throw new Error('Failed'); };
  await app.setDynamicDataSources({ currentDataSource: source(3) });
  assert.equal(app.getLayers()[0].loadState, 'error');
});

test('restoration applies hidden band state before fetching temporal records', async () => {
  const { app, calls } = fixture();
  await app.restoreState({ activeDocumentId: 'dynamic', currentDataSource: source(1),
    bandVisibility: { dynamic: { 'current-results': false } } });
  assert.equal(calls.length, 0);
  assert.equal(app.getLayers()[0].visible, false);
});

test('a parameterized Workspace band loads only after its Filter Form search and keeps that result', async () => {
  const { app, calls } = fixture();
  const template = [{ t: '48' }, { 'f:237': '$X1$' }];
  await app.setDynamicDataSources({ workspaceDataSources: [source(5, template)] });
  const band = app.getLayers().find((layer) => layer.workspaceEntry);
  assert.equal(band.parametersRequired, true);
  assert.equal(calls.some((query) => JSON.stringify(query).includes('$X1$')), false);
  const resolved = [{ t: '48' }, { 'f:237': '12' }];
  await app.setDynamicDataSources({ currentDataSource: source(5, resolved) });
  assert.equal(app.getLayers().find((layer) => layer.workspaceEntry).parametersRequired, false);
  assert.deepEqual(calls.at(-1), resolved);
  await app.setDynamicDataSources({ currentDataSource: source(1) });
  const kept = app.contexts.find((item) => item.workspaceEntry);
  assert.deepEqual(kept.query, resolved);
  assert.equal(kept.loadState, 'loaded');
});

test('Reload of the Workspace document, the result and changed records request again (plan 42)', async () => {
  const { app, calls } = fixture();
  await app.setDynamicDataSources({ currentDataSource: source(1), workspaceDataSources: [source(2)] });
  calls.length = 0;
  await app.activateMapDocument('dynamic', { force: true });
  assert.deepEqual([...calls].sort(), ['t:1', 't:2'], 'the bands kept by the rebuild too');
  calls.length = 0;
  await app.refreshResult();
  assert.deepEqual(calls, ['t:1']);
  calls.length = 0;
  assert.deepEqual(await app.refreshRecords([77]), []);
  assert.deepEqual(calls, []);
  assert.deepEqual(await app.refreshRecords([1], { result: false }), [1]);
  assert.deepEqual(calls, ['t:2']);
});

test('changed records in a hidden band or a document not shown now: loaded when it is shown (plan 42)', async () => {
  const { app, calls } = fixture();
  await app.setDynamicDataSources({ currentDataSource: source(1), workspaceDataSources: [source(2)] });
  const other = app.getLayers()[1].id;
  await app.setLayerVisibility(other, false);
  calls.length = 0;
  await app.refreshRecords([1]);
  assert.deepEqual(calls, ['t:1']);
  await app.setLayerVisibility(other, true);
  assert.deepEqual(calls, ['t:1', 't:2']);

  await app.activateMapDocument(5);
  calls.length = 0;
  await app.refreshRecords([1]);
  assert.deepEqual(calls, ['t:10']);
  await app.activateMapDocument('dynamic');
  assert.deepEqual([...calls].sort(), ['t:1', 't:10', 't:2']);
});

test('a new current result is zoomed to with Zoom to extent, the same result again is not (2026-12-24)', async () => {
  const { app, renders } = fixture();
  await app.setDynamicDataSources({ currentDataSource: source(1) });
  assert.equal(renders.at(-1).fit, true);
  await app.setDynamicDataSources({ currentDataSource: source(1), workspaceDataSources: [] });
  assert.equal(renders.at(-1).fit, false);
  app.config.behaviour = { zoomToExtent: false };
  await app.setDynamicDataSources({ currentDataSource: source(2) });
  assert.equal(renders.at(-1).fit, false);
});

test('a band of the host is the first one of every document, loaded once, and leads the zoom (plan 44)', async () => {
  const { app, calls, renders } = fixture();
  await app.setDynamicDataSources({ currentDataSource: source(1) });
  await app.addLayer({ id: 'story', title: 'StoryMap: War', query: [{ ids: '7,8' }], fit: true });
  assert.deepEqual(app.getLayers().map((layer) => layer.id), ['story', 'current-results']);
  assert.deepEqual([renders.at(-1).fit, renders.at(-1).fitGroups], [true, ['story']]);
  await app.activateMapDocument(5);
  assert.deepEqual(app.getLayers().map((layer) => layer.id), ['story', 'map-layer-10-0']);
  assert.deepEqual(renders.at(-1).fitGroups, ['story']);
  assert.equal(calls.filter((query) => Array.isArray(query) && query[0]?.ids).length, 1);
  // the same story: only its title
  await app.addLayer({ id: 'story', title: 'Other', query: [{ ids: '7,8' }] });
  assert.equal(calls.filter((query) => Array.isArray(query) && query[0]?.ids).length, 1);
  assert.equal(app.getLayers()[0].title, 'Other');
  // the query of a website page is one band more; the state has no band of the host
  await app.setQuery('t:3');
  assert.deepEqual(app.getLayers().map((layer) => layer.id), ['story', 'current', 'map-layer-10-0']);
  assert.deepEqual(app.getState().contexts.map((context) => context.id), ['current', 'map-layer-10-0']);
  assert.equal(await app.removeLayer('story'), true);
  assert.deepEqual(app.getLayers().map((layer) => layer.id), ['current', 'map-layer-10-0']);
  await app.activateMapDocument('dynamic');
  assert.deepEqual(app.getLayers().map((layer) => layer.id), ['current-results']);
  assert.equal(await app.removeLayer('story'), false);
});

test('the controls are locked while a story map leads the timeline (plan 44)', () => {
  const { app } = fixture();
  let changed = 0;
  app.addEventListener('heurist-timeline-documents-changed', () => changed++);
  assert.equal(app.setControlsLocked(true), true);
  assert.equal(app.setControlsLocked(true), false);
  assert.equal(app.controlsLocked, true);
  assert.equal(changed, 1);
});

test('resultOverlay: the current result is a band of the map document shown (plan 44)', async () => {
  const { app, calls, renders } = fixture();
  app.config.documents = { resultOverlay: true };
  await app.setDynamicDataSources({ currentDataSource: source(1) });
  await app.activateMapDocument(5);
  assert.deepEqual(app.getLayers().map((layer) => layer.id), ['current-results', 'map-layer-10-0']);
  assert.equal(calls.filter((query) => query === 't:1').length, 1, 'not loaded again');
  await app.setDynamicDataSources({ currentDataSource: source(2) });
  assert.equal(app.activeDocumentId, '5');
  assert.equal(calls.at(-1), 't:2');
  assert.deepEqual(renders.at(-1).fitGroups, ['current-results']);
  await app.addLayer({ id: 'story', title: 'S', query: [{ ids: '7' }] });
  assert.deepEqual(app.getLayers().map((layer) => layer.id), ['story', 'current-results', 'map-layer-10-0']);
  // off again: only the bands of the document
  app.config.documents = {};
  await app.removeLayer('story');
  assert.deepEqual(app.getLayers().map((layer) => layer.id), ['map-layer-10-0']);
});

test('a band of a map document takes the date fields of its layer or Query Source (2027-01-01)', async () => {
  const { app } = fixture();
  const requests = [];
  app.provider = { load: async (band) => { requests.push(band.timefields); return response; } };
  let timeline = { enabled: true, fields: ['48:9'] };
  app.apiClient = { get: async (url) => (url.includes('/document/')
    ? { format: 'heurist-map-document', version: 1, title: 'Document', layers: [{ id: 10 }] }
    : { format: 'heurist-map-layer', version: 1, id: 10, title: 'Layer', source: { type: 'heurist-query', query: 't:48' }, timeline }) };
  await app.activateMapDocument(5);
  assert.deepEqual(requests, [['48:9']]);

  // none selected: every date field
  timeline = { enabled: false, fields: [] };
  await app.activateMapDocument(6);
  assert.equal(requests[1], null);
});

test('Refresh of a band of a map document reads its layer and Query Source again (2027-01-01)', async () => {
  const { app, calls } = fixture();
  let layer = { format: 'heurist-map-layer', version: 1, id: 10, title: 'Layer', source: { type: 'heurist-query', query: 't:10' } };
  let fail = false;
  app.apiClient = { get: async (url) => {
    if (url.includes('/document/')) return { format: 'heurist-map-document', version: 1, title: 'Document', layers: [{ id: 10 }] };
    if (fail) throw new Error('server');
    return layer;
  } };
  await app.activateMapDocument(5);
  const { id } = app.getLayers()[0];
  layer = { ...layer, title: 'New title', source: { type: 'heurist-query', query: 't:12' }, timeline: { fields: ['12:9'] } };
  await app.reloadLayer(id);
  assert.deepEqual(calls, ['t:10', 't:12']);
  assert.deepEqual(app.contexts[0].timefields, ['12:9']);
  assert.equal(app.getLayers()[0].title, 'New title');
  assert.equal(app.getLayers()[0].loadState, 'loaded');

  fail = true;
  await app.reloadLayer(id);
  assert.equal(app.getLayers()[0].loadState, 'error');
  fail = false;
  await app.reloadLayer(id);
  assert.equal(app.getLayers()[0].loadState, 'loaded');
});
