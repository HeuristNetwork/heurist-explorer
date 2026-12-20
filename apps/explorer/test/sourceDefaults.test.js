/**
 * Default geographic and time fields in a DataSource: run time, module bridge, new Query Source (plan 43).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { withRuntimeDefaults, withSavedDefaults, withoutRuntimeDefaults } from '../src/core/sourceDefaults.js';
import { dataSourceFields } from '../src/tools/export/exportParams.js';
import { IframeModuleAdapter } from '../src/modules/IframeModuleAdapter.js';

const STRUCTURES = { 10: [[134, 'resource'], [28, 'geo'], [9, 'date']], 12: [[28, 'geo'], [10, 'date']] };
const dbdefs = {
  fields: (rty) => (STRUCTURES[rty] || []).map(([id, type]) => ({ id, type })),
  fieldGlobal: (id) => (id === 134 ? { targetTypes: [12] } : {})
};
const settings = { own: true, geo: { linked: true, types: [12] }, time: { linked: true, types: [12] } };
const GEO = ['10:28', '10:lt134:12:28'];
const TIME = ['10:9', '10:lt134:12:10'];
const person = (presentation) => ({ reference: { key: 'q' }, request: { q: 't:10' }, ...(presentation ? { presentation } : {}) });

test('run time: defaults under their own keys, only where nothing is selected', () => {
  const source = person();
  const result = withRuntimeDefaults(source, dbdefs, settings);
  assert.deepEqual(result.presentation, { map: { defaultGeoFields: GEO }, timeline: { defaultFields: TIME } });
  assert.equal('presentation' in source, false, 'the source is not changed');
  const selected = withRuntimeDefaults(person({ map: { geoFields: ['10:28'] }, timeline: { fields: [] } }), dbdefs, settings);
  assert.deepEqual(selected.presentation, { map: { geoFields: ['10:28'] }, timeline: { fields: [], defaultFields: TIME } });
  const network = { places: { transition: [], end: ['10:lt134:12:28'] } };
  const map = withRuntimeDefaults(person({ map: { network } }), dbdefs, settings).presentation.map;
  assert.equal('defaultGeoFields' in map, false, 'an empty begin of a network has its own meaning');
  assert.equal(withRuntimeDefaults(source, dbdefs, null), source);
});

test('a source sent back by a module has no defaults', () => {
  const back = withoutRuntimeDefaults(withRuntimeDefaults(person({ map: { opacity: 1 } }), dbdefs, settings));
  assert.deepEqual(back.presentation, { map: { opacity: 1 }, timeline: {} });
});

test('a new Query Source has them as selected fields', () => {
  assert.deepEqual(withSavedDefaults(person(), dbdefs, settings).presentation, { map: { geoFields: GEO }, timeline: { fields: TIME } });
});

test('Export uses the defaults when nothing is selected', () => {
  const fields = dataSourceFields(withRuntimeDefaults(person({ map: { geoFields: [] } }), dbdefs, settings));
  assert.deepEqual([fields.geo, fields.time], [GEO, TIME]);
});

test('Map gets them, the adapter and Show data do not keep them', async () => {
  const given = [];
  const shown = [];
  const adapter = new IframeModuleAdapter({
    id: 'map', type: 'map', container: null, url: '', hostActions: { showDatasource: (source) => shown.push(source) },
    withDefaults: async (source) => withRuntimeDefaults(source, dbdefs, settings)
  });
  adapter.api = { setDynamicDataSources: async (value) => { given.push(value); return true; } };
  await adapter.setDataSource(person());
  assert.deepEqual(given[0].currentDataSource.presentation.map.defaultGeoFields, GEO);
  assert.equal(adapter.dataSource.presentation, undefined);
  await adapter.setWorkspaceDataSources([person()]);
  assert.deepEqual(given[1].workspaceDataSources[0].presentation.timeline.defaultFields, TIME);
  await adapter._createChildHostBridge().showDatasource(given[0].currentDataSource);
  assert.deepEqual(shown[0].presentation, { map: {}, timeline: {} });
});
