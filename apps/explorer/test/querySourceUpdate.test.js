/**
 * @file querySourceUpdate.test.js
 * @brief Save / Update of the Query Source editor opens the Quick editor (2026-12-14).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { DataSourceActions } = await import('../src/widgets/query-source/DataSourceActions.js');
const { ExplorerApplication } = await import('../src/core/ExplorerApplication.js');

const attached = { reference: { type: 'source', id: 7, key: 'source:7' }, title: 'People', request: { q: 't:10' }, presentation: {} };
const detached = { reference: { type: 'query', id: null, key: 'query:draft' }, title: '', request: { q: 't:10' }, presentation: {} };

test('the inline button is Update while attached, Save when detached; it calls onEditSource', async () => {
  const edited = [];
  const saved = [];
  const actions = new DataSourceActions({
    inline: true,
    onEditSource: (draft) => edited.push(draft),
    onSaveSource: (draft) => saved.push(draft),
    onUpdateSource: (draft) => saved.push(draft)
  });
  actions.attach(document.createElement('div')).render();
  const button = actions.container.querySelector('.h-dsa-save');
  actions.setDataSource(attached, { getDraft: () => attached });
  await flush();
  assert.equal(button.textContent, 'Update');
  assert.match(button.title, /Update Source/);
  button.click();
  await flush();
  assert.equal(edited.length, 1);
  assert.equal(edited[0].reference.id, 7);
  actions.setDataSource(detached, { getDraft: () => detached });
  await flush();
  assert.equal(button.textContent, 'Save');
  assert.match(button.title, /Save as Source/);
  assert.equal(saved.length, 0, 'the inline values are not saved directly');
});

/** ExplorerApplication with the parts editCurrentQuerySource uses. */
function app(result) {
  const application = Object.create(ExplorerApplication.prototype);
  const calls = { quick: [], saved: [], activated: [] };
  application.canSaveSources = () => true;
  application._ensureDbDefs = async () => ({
    dbconst: (code) => ({ DT_NAME: 1, DT_QUERY_STRING: 2, DT_FILTER_FORM: 3, DT_EXPANSION_RULES: 4, TRM_YES: 5, TRM_NO: 6 })[code] || 0
  });
  application.recordEditing = { quickEditQuerySource: async (id, options) => { calls.quick.push([id, options]); return result; } };
  application._querySourceSaved = async (id) => { calls.saved.push(id); return application.savedSource; };
  application.activateDataSource = async (source) => { calls.activated.push(source); };
  return { application, calls };
}

test('Update: the Quick editor of the attached Query Source with the current filter', async () => {
  const { application, calls } = app({ saved: true, recordId: 7 });
  application.savedSource = attached;
  assert.deepEqual(await application.editCurrentQuerySource(attached), { saved: true, recordId: 7 });
  assert.deepEqual(calls.quick, [[7, { values: { 2: 't:10', 3: '' } }]]);
  assert.deepEqual(calls.saved, [7]);
  assert.equal(calls.activated.length, 0, 'the same filter is not run again');
});

test('Save: a new Query Source with name, filter and rules; a changed filter runs', async () => {
  const { application, calls } = app({ saved: true, recordId: 9 });
  application.savedSource = { ...attached, request: { q: 't:12' } };
  const draft = { ...detached, title: 'Persons', request: { q: 't:10', rules: [{ levels: [] }] } };
  await application.editCurrentQuerySource(draft);
  assert.deepEqual(calls.quick, [[0, { values: { 2: 't:10', 3: '', 1: 'Persons', 4: '[{"levels":[]}]' } }]]);
  assert.deepEqual(calls.saved, [9]);
  assert.equal(calls.activated.length, 1);
});

test('closed without saving: nothing changes', async () => {
  const { application, calls } = app({ saved: false, recordId: 0 });
  assert.deepEqual(await application.editCurrentQuerySource(detached), { saved: false, recordId: null });
  assert.equal(calls.saved.length, 0);
});

test('with the inline editor Save / Update saves directly (canEditSource false)', async () => {
  const edited = [];
  const saved = [];
  const actions = new DataSourceActions({
    inline: true,
    canEditSource: () => false,
    onEditSource: (draft) => edited.push(draft),
    onUpdateSource: (draft, id) => { saved.push(id); return { saved: true }; }
  });
  actions.attach(document.createElement('div')).render();
  actions.setDataSource(attached, { getDraft: () => attached });
  await flush();
  const { HMsg } = await import('#shared/ui');
  const flash = HMsg.showMsgFlash;
  HMsg.showMsgFlash = () => {};
  try {
    actions.container.querySelector('.h-dsa-save').click();
    await flush();
  } finally {
    HMsg.showMsgFlash = flash;
  }
  assert.equal(edited.length, 0);
  assert.deepEqual(saved, [7]);
});

test('another source over a changed draft: asked only with the inline editor, else the changes are dropped', async () => {
  for (const [inline, dirty, allowDirty, asks] of [[false, true, false, 0], [true, true, false, 1], [true, false, false, 0], [true, true, true, 0]]) {
    const application = Object.create(ExplorerApplication.prototype);
    let asked = 0;
    let opened = 0;
    application.uiConfigValue = { inlineSourceEditor: inline };
    application._currentQuerySourcePanel = () => ({
      isDirty: () => dirty, getDraftDataSource: () => attached, setDataSource: () => { opened += 1; }
    });
    application._confirmQuerySourceNavigation = async () => { asked += 1; return false; };
    // a parameterized source opens its form and needs no modules
    await application.activateDataSource({ ...detached, request: { q: 't:10 f:1:$X1$' } }, { allowDirty });
    assert.equal(asked, asks);
    assert.equal(opened, asks ? 0 : 1, 'the new source is opened unless the question was cancelled');
  }
});
