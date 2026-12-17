/** The pen of the current Query Source on its band row (plan 21a §8). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { TimelineLayerPanel } = await import('../src/ui/TimelineLayerPanel.js');

test('the pen of the time fields: the current source only', () => {
  const pens = (layer, sourceFieldsEditing = true) => {
    const panel = Object.create(TimelineLayerPanel.prototype);
    panel.container = document.createElement('div');
    panel.api = { getHostCapabilities: () => ({ sourceFieldsEditing }), editSourceFields: () => {} };
    panel.render([{ id: 'current-results', title: 'A', loadState: 'loaded', count: 0, activeDataSource: true, options: { dataSource: {} }, ...layer }]);
    return panel.container.querySelectorAll('.fa-pencil').length;
  };
  assert.equal(pens({}), 1);
  assert.equal(pens({ id: 'workspace-1', workspaceEntry: true }), 1);
  assert.equal(pens({ activeDataSource: false }), 0);
  assert.equal(pens({ id: 'story', options: {} }), 0);
  assert.equal(pens({}, false), 0);
});
