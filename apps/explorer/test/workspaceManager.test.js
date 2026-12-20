/**
 * @file workspaceManager.test.js
 * @brief Saved workspaces of Explorer (plan 21b): the choice, the items, the panel and the order of the editor.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-explorer
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
// the fake elements are not attached to a page
Object.defineProperty(globalThis.HTMLElement.prototype, 'isConnected', { configurable: true, get: () => true });
const { HMsg } = await import('#shared/ui');
const { WorkspaceManager } = await import('../src/workspaces/WorkspaceManager.js');
const { openWorkspaceEditor, visibilityHint } = await import('../src/workspaces/WorkspaceEditor.js');
const { ExplorerApplication } = await import('../src/core/ExplorerApplication.js');
const { ExplorerWorkspace } = await import('../src/core/ExplorerWorkspace.js');
const { workspaceSettings } = await import('#shared/data/workspaces.js');
const { ExplorerControlPanel } = await import('../src/ui/ExplorerControlPanel.js');

const IDS = { RT_PRESENTATION_SET: 138, DT_NAME: 1, DT_CONFIGURATION: 1180, DT_PRESENTATION_TYPE: 1200, TRM_PRESENTATION_WORKSPACE: 900 };
const configuration = { items: [{ kind: 'source', id: 3 }, { kind: 'source', id: 99 }, { kind: 'source', id: 1 }, { kind: 'source', id: 7 }], active: 'source:1' };

/** A manager over one workspace; sources 1 and 3 are in the list, 7 has another owner, 99 was deleted. */
async function setup() {
  const store = new Map();
  const apiClient = { get: async (path, { query }) => (query.q[0].ids
    ? { records: [{ rec_ID: '7', rec_OwnerUGrpID: '5', rec_OwnerName: 'Historians', rec_NonOwnerVisibility: 'viewable', details: { 1: ['Seven'] } }] }
    : { records: [{ rec_ID: '8', rec_NonOwnerVisibility: 'public', details: { 1: ['Towns'], 1180: [JSON.stringify(configuration)] } }] }) };
  const sources = { 1: { id: 1, title: 'One', ownerGroupId: 2 }, 3: { id: 3, title: 'Three', ownerGroupId: 0, hasRules: true } };
  const options = { apiClient, database: 'db', dbDefsProvider: async () => ({ dbconst: (code) => IDS[code] || 0 }),
    getSource: (id) => sources[id] || null, storage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) } };
  const manager = new WorkspaceManager(options);
  await manager.load();
  return { manager, options };
}

test('items in the stored order, a deleted source ignored, one of another owner read', async () => {
  const { manager } = await setup();
  assert.deepEqual(manager.items(8).map((item) => [item.key, item.title, item.ownerGroupId]),
    [['source:3', 'Three', 0], ['source:1', 'One', 2], ['source:7', 'Seven', 5]]);
});

test('the choice is kept for the next visit; a deleted workspace gives all sources', async () => {
  const { manager, options } = await setup();
  assert.equal(manager.currentKey, 'all');
  manager.setCurrent(8);
  const next = new WorkspaceManager(options);
  assert.equal(next.currentKey, 'all', 'not loaded');
  await next.load();
  assert.equal(next.currentKey, '8');
  next.workspaces = [];
  assert.equal(next.currentKey, 'all');
});

test('the docked panel: list of workspaces, choosing one shows its sources', async () => {
  const { manager } = await setup();
  let shown = false;
  const chosen = [];
  const application = {
    workspaces: manager,
    workspace: { list: () => [{ key: 'source:1', title: 'One', reference: { type: 'source', id: 1 } }] },
    getQuerySources: () => [{ id: 1, title: 'One', ownerGroupId: 2 }],
    isListsDocked: () => true,
    canEditWorkspaces: () => true,
    chooseWorkspace: async (key) => { chosen.push(key); },
    authoringDock: { listElement: document.createElement('div'), isListShown: () => shown, setListShown: (on) => { shown = on; } }
  };
  const panel = new ExplorerControlPanel({ application });
  panel._showDockedList('query-sources');
  const host = application.authoringDock.listElement;
  const titles = (selector) => [...host.querySelectorAll(selector)].map((item) => item.textContent);
  assert.deepEqual(titles('.h-explorer-source-title'), ['One']);
  const toggle = () => [...host.querySelectorAll('.heurist-icon-button')].find((button) => ['Workspace', 'Query Sources'].includes(button.title));
  const icon = () => host.querySelector('.h-explorer-panel-icon').className;
  assert.match(icon(), /fa-filter/);
  toggle().click();
  assert.deepEqual(titles('.h-explorer-source-title'), ['All Query Sources', 'Selected (1)', 'Towns']);
  assert.match(icon(), /fa-object-group/);
  assert.equal(toggle().title, 'Query Sources');
  [...host.querySelectorAll('.h-explorer-source-select')][2].click();
  await flush();
  assert.deepEqual(titles('.h-explorer-source-title'), ['Three', 'One', 'Seven']);
  assert.equal(host.querySelector('strong').textContent, 'Towns');
  assert.deepEqual(chosen, ['8']);
  // Selected: the list of the Workspace button, with its tools
  toggle().click();
  [...host.querySelectorAll('.h-explorer-source-select')][1].click();
  assert.equal(panel.dockedList, 'workspace');
  const tools = [...host.querySelectorAll('.heurist-icon-button')].map((button) => button.title);
  assert.ok(tools.includes('Save as workspace') && tools.includes('Clear Selected'));
});

test('editor: Add from Selected, then Save with the order and the active source', async (t) => {
  const { showMsgDlg, closeMsgDlg, showMsgErr } = HMsg;
  t.after(() => { Object.assign(HMsg, { showMsgDlg, closeMsgDlg, showMsgErr }); });
  let dialog = null;
  HMsg.showMsgDlg = (body, options) => { dialog = { body, ...options }; return null; };
  HMsg.closeMsgDlg = () => {};
  const saved = [];
  HMsg.showMsgErr = () => {};
  const done = openWorkspaceEditor({
    workspace: { id: 8, title: 'Towns', names: ['Towns'], settings: workspaceSettings({ items: [{ kind: 'source', id: 3, title: 'Three' }], active: 'source:3', group: true }) },
    selected: [{ id: 1, title: 'One' }],
    browseSources: async () => [5, 3],
    readSources: async (ids) => new Map(ids.filter((id) => id !== 99)
      .map((id) => [id, { title: `Source ${id}`, visibility: id === 5 ? 'hidden' : 'public', public: id !== 5, ownerName: 'Historians' }])),
    save: async (workspace) => { saved.push(workspace); return 8; }
  });
  for (let i = 0; i < 5; i += 1) await flush();
  const press = async (text) => {
    [...dialog.body.querySelectorAll('button')].find((item) => item.textContent.trim() === text).click();
    for (let i = 0; i < 5; i += 1) await flush();
  };
  const hint = () => dialog.body.querySelector('.h-workspace-editor-hint').textContent;
  await press('Clear all');
  assert.equal(hint(), '');
  await press('Select Query Sources');
  assert.equal(hint(), 'Query Sources will be visible for: Historians (1: Source 5); everyone (1)');
  await press('Clear all');
  dialog.buttons.find((button) => button.label === 'Save').onClick();
  for (let i = 0; i < 5; i += 1) await flush();
  assert.equal(saved.length, 0, 'an empty list is not saved');
  await press('Select Query Sources');
  await press('Add from Selected');
  dialog.buttons.find((button) => button.label === 'Save').onClick();
  assert.equal(await done, 8);
  assert.deepEqual(saved[0].settings, {
    items: [5, 3, 1].map((id) => ({ kind: 'source', id, title: `Source ${id}` })),
    mode: 'list', group: true, search: false, active: null
  });
});

test('editor: a new folder turns the tree on and takes the next sources', async (t) => {
  const { showMsgDlg, closeMsgDlg, showMsgErr } = HMsg;
  t.after(() => { Object.assign(HMsg, { showMsgDlg, closeMsgDlg, showMsgErr }); });
  const dialogs = [];
  HMsg.showMsgDlg = (body, options) => { dialogs.push({ body, ...options }); return null; };
  HMsg.closeMsgDlg = () => {};
  let saved = null;
  const done = openWorkspaceEditor({
    workspace: { id: 8, title: 'Towns', names: ['Towns'], settings: workspaceSettings({ items: [{ kind: 'source', id: 3 }], group: true }) },
    selected: [{ id: 1, title: 'One' }],
    readSources: async (ids) => new Map(ids.map((id) => [id, { title: `Source ${id}`, public: true }])),
    save: async (workspace) => { saved = workspace; return 8; }
  });
  const settle = async () => { for (let i = 0; i < 8; i += 1) await flush(); };
  const press = async (text) => {
    [...dialogs[0].body.querySelectorAll('button')].find((item) => item.textContent.trim() === text).click();
    await settle();
  };
  await settle();
  await press('Add folder');
  assert.equal(dialogs.length, 2, 'the name is asked');
  const name = dialogs[1].body.querySelector('input');
  name.value = 'Places';
  name.dispatchEvent(new Event('input', { bubbles: true }));
  name.dispatchEvent(new Event('change', { bubbles: true }));
  dialogs[1].buttons[0].onClick();
  await settle();
  await press('Add from Selected');
  dialogs[0].buttons.find((button) => button.label === 'Save').onClick();
  assert.equal(await done, 8);
  assert.equal(saved.settings.mode, 'tree');
  assert.deepEqual(saved.settings.items, [{ kind: 'source', id: 3, title: 'Source 3' },
    { folder: 'Places', children: [{ kind: 'source', id: 1, title: 'Source 1' }] }]);
});

test('hint: names of the sources that not everyone sees', () => {
  const info = new Map([1, 2, 3, 4, 5, 6, 7].map((id) => [id, { title: `S${id}`, visibility: 'viewable', public: id === 1, ownerName: 'A' }]));
  assert.equal(visibilityHint([1, 2, 3, 4, 5, 6, 7, 99], info),
    'Query Sources will be visible for: everyone (1); logged-in users (6: S2, S3, S4, S5, S6, ...)');
});

test('Selected: sources added hidden, shown at the first run, kept when the source is saved', () => {
  const store = new Map();
  const workspace = new ExplorerWorkspace({ database: 'db', storage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) } });
  const source = { type: 'source', id: 4 };
  workspace.add(source, { title: 'Four', hidden: true });
  assert.deepEqual(workspace.get('source:4').presentation, { map: { visible: false }, timeline: { visible: false } });
  workspace.update('source:4', { map: { geoFields: ['a'] } });
  assert.equal(workspace.get('source:4').presentation.map.visible, false);
  assert.equal(workspace.reveal('source:4'), true);
  assert.deepEqual(workspace.get('source:4').presentation, { map: { visible: true }, timeline: { visible: true } });
  assert.equal(workspace.reveal('source:4'), false);
  // hidden by the user after it was shown: a run does not show it again
  workspace.add({ type: 'source', id: 5 }, { hidden: true });
  workspace.update('source:5', { map: { visible: true } });
  workspace.update('source:5', { map: { visible: false } });
  assert.equal(workspace.reveal('source:5'), false);
});

test('a new Query Source is added to the workspace it was made in', async () => {
  const { manager, options } = await setup();
  const saved = [];
  const added = [];
  const application = Object.assign(Object.create(ExplorerApplication.prototype), {
    workspaces: manager,
    apiClient: { ...options.apiClient, request: async (path, { body }) => { saved.push([path, JSON.parse(body.details[1180][0]).items.map((item) => item.id)]); return {}; } },
    recordEditing: { quickEditQuerySource: async () => ({ saved: true, recordId: 5 }) },
    querySources: { load: async () => [], get: () => ({ title: 'Five' }) },
    _ensureDbDefs: options.dbDefsProvider,
    addDataSourceToWorkspace: (source, { title }) => added.push([source.reference.id, title])
  });
  await application.quickEditQuerySource(0, { addTo: '8' });
  assert.deepEqual(saved, [['/presentation/8', [3, 99, 1, 7, 5]]]);
  await application.quickEditQuerySource(0, { addTo: 'selected' });
  assert.deepEqual(added, [[5, 'Five']]);
  await application.quickEditQuerySource(0);
  assert.equal(saved.length + added.length, 2);
});
