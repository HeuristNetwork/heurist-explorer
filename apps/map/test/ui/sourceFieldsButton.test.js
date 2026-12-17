/** The pen of the current Query Source on its layer row (plan 21a §8). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { LayerPanelItem } = await import('../../src/ui/LayerPanelItem.js');

const dataSource = { reference: { key: 'source:5' } };
const layer = (extra = {}, options = {}) => ({
  id: 'current-results', title: 'A', loadState: 'loaded', featureCount: 3, visible: true, activeDataSource: true, style: {},
  source: { type: 'heurist-query' }, options: { dataSource, ...options }, ...extra
});

test('the pen: the current source only, also with an error or as a Workspace layer; not without the host', () => {
  let edited = 0;
  const pen = (item, sourceFieldsEditing = true) => new LayerPanelItem({
    layer: item, showLegend: false,
    api: { getHostCapabilities: () => ({ sourceFieldsEditing }), editSourceFields: () => { edited += 1; } }
  }).element.querySelector('.heurist-map-edit-source-fields');
  pen(layer()).click();
  assert.equal(edited, 1);
  assert.ok(pen(layer({ loadState: 'error' })));
  assert.ok(pen(layer({ featureCount: 0 })));
  assert.ok(pen(layer({ id: 'workspace-1' }, { workspaceEntry: true })));
  assert.equal(pen(layer({ activeDataSource: false })), null);
  assert.equal(pen(layer({ id: '42', recordId: 42 })), null, 'a layer of a map document');
  assert.equal(pen(layer({}, { dataSource: null })), null, 'no current result');
  assert.equal(pen(layer(), false), null);
});
