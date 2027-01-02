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
const { ExplorerWorkspace, SELECTED_LIMIT } = await import('../src/core/ExplorerWorkspace.js');
const { workspaceSettings } = await import('#shared/data/workspaces.js');
const { ExplorerControlPanel } = await import('../src/ui/ExplorerControlPanel.js');

const IDS = { RT_PRESENTATION_SET: 138, DT_NAME: 1, DT_CONFIGURATION: 1180, DT_PRESENTATION_TYPE: 1200, TRM_PRESENTATION_WORKSPACE: 900 };
const configuration = { items: [{ kind: 'source', id: 3 }, { kind: 'source', id: 99 }, { kind: 'source', id: 1 }, { kind: 'source', id: 7 }], active: 'source:1' };

/** A manager over one workspace; sources 1 and 3 are in the list, 7 has another owner, 99 was deleted. */
async function setup() {
  const store = new Map();
  const apiClient = { get: async (path, { query }) => (query.q[0].ids
    ? { records: [{ rec_ID: '7', rec_OwnerUGrpID: '5', rec_OwnerName: 'Historians', rec_NonOwnerVisibility: 'viewable', details: { 1: ['Seven'] } }] }
    : { records: [{ rec_ID: '8', rec_OwnerUGrpID: '0', rec_NonOwnerVisibility: 'public', details: { 1: ['Towns'], 1180: [JSON.stringify(configuration)] } }] }) };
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

  // the toolbar button (2027-01-02): the list of workspaces, also over Selected; a second click hides it
  const list = ['All Query Sources', 'Selected (1)', 'Towns'];
  const current = () => host.querySelector('.is-current')?.querySelector('.h-explorer-source-title')?.textContent;
  const press = async () => { panel.openWorkspace(); await flush(); };
  await press();
  assert.deepEqual(titles('.h-explorer-source-title'), list);
  assert.equal(current(), 'Selected (1)');
  toggle().click();
  assert.equal(host.querySelector('strong').textContent, 'Selected', 'back to where it was opened');
  await press();
  await press();
  assert.equal(shown, false);
  await press();
  assert.equal(shown, true);
  assert.deepEqual(titles('.h-explorer-source-title'), list);
  assert.equal(current(), 'Towns', 'the last chosen workspace');
  toggle().click();
  assert.equal(panel.dockedList, 'query-sources');
  assert.equal(host.querySelector('strong').textContent, 'Towns');
});

test('the list by owner: own, groups, other users with their names; the pen by the rights', async (t) => {
  const { showMsgErr } = HMsg;
  t.after(() => { HMsg.showMsgErr = showMsgErr; });
  const { manager } = await setup();
  const workspace = (id, title, ownerGroupId, ownerName) => ({ id, title, names: [title], ownerGroupId, ownerName, settings: workspaceSettings() });
  manager.workspaces = [workspace(1, 'Alps', 9, 'Ian'), workspace(2, 'Baltic', 5, 'Historians'), workspace(3, 'Crete', 2, 'Artem'),
    workspace(4, 'Delta', 0, 'Everyone'), workspace(5, 'Elbe', 6, 'Readers')];
  const data = { currentUserId: 2, isDbAdmin: false, users: [{ id: 2, name: 'Artem' }],
    groups: [{ id: 5, name: 'Historians', role: 'member' }, { id: 6, name: 'Readers', role: 'none' }] };
  const application = Object.assign(Object.create(ExplorerApplication.prototype), {
    workspaces: manager, workspace: { list: () => [] }, userGroups: { data }, canEditRecordType: () => true
  });
  manager.getUserData = () => application.userGroups.data;
  const sections = () => manager.sections().map((section) => [section.label, section.items.map((item) => item.title)]);
  // the workspaces of other users are not listed (SHOW_OTHER_USERS), only found by their id
  assert.deepEqual(sections(), [['Mine (Artem)', ['Crete']], ['Historians', ['Baltic']], ['Everyone', ['Delta']]]);
  manager.setCurrent(1);
  assert.equal(manager.currentKey, 'all');
  assert.equal(manager.get(1).title, 'Alps');
  manager.showOthers = true;
  assert.equal(manager.currentKey, '1');
  manager.setCurrent('all');
  assert.deepEqual(sections(), [['Mine (Artem)', ['Crete']], ['Historians', ['Baltic']], ['Everyone', ['Delta']], ['Other users', ['Alps', 'Elbe']]]);
  const editable = () => manager.list().filter((item) => application.canEditWorkspace(item.id)).map((item) => item.title);
  assert.deepEqual(editable(), ['Baltic', 'Crete', 'Delta']);

  const panel = new ExplorerControlPanel({ application });
  const built = panel._buildWorkspaceChooser();
  const buttons = (title) => [...built.querySelectorAll('.heurist-icon-button')].filter((button) => button.title.startsWith(title)).length;
  assert.deepEqual([buttons('Edit workspace'), buttons('Copy to Selected')], [3, 5]);
  assert.deepEqual([...built.querySelectorAll('.h-explorer-workspace-owner')].map((item) => item.textContent), ['Ian', 'Readers']);

  let message = '';
  HMsg.showMsgErr = (text) => { message = text; };
  application._ensureDbDefs = async () => assert.fail('the editor is not opened');
  assert.equal(await application.openWorkspaceEditor(1), null);
  assert.match(message, /can not edit this workspace/);

  data.isDbAdmin = true;
  assert.equal(editable().length, 5, 'an administrator');
  application.userGroups.data = null;
  assert.equal(manager.sections(), null, 'a guest');
  manager.showOthers = false;
  assert.deepEqual(manager.list().map((item) => item.title), ['Delta'], 'a guest: only the ones of Everyone');
  assert.deepEqual(editable(), []);
  application.userGroups.data = data;
  manager.workspaces = [workspace(3, 'Crete', 2, 'Artem')];
  assert.equal(manager.sections(), null, 'only own ones: a plain list');
});

test('editor: Add from Selected, then Save with the order and the active source', async (t) => {
  const { showMsgDlg, closeMsgDlg, showMsgErr } = HMsg;
  t.after(() => { Object.assign(HMsg, { showMsgDlg, closeMsgDlg, showMsgErr }); });
  let dialog = null;
  let question = null;
  HMsg.showMsgDlg = (body, options) => {
    if (options.message) question = options;
    else dialog = { body, ...options };
    return null;
  };
  HMsg.closeMsgDlg = () => {};
  const saved = [];
  HMsg.showMsgErr = () => {};
  const done = openWorkspaceEditor({
    workspace: { id: 8, title: 'Towns', names: ['Towns'], settings: workspaceSettings({ items: [{ kind: 'source', id: 99, title: 'Gone' }, { kind: 'source', id: 3, title: 'Three' }], active: 'source:99', group: true }) },
    otherNames: ['Rivers', 'towns '],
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
  const rows = () => dialog.body.querySelectorAll('.h-tree-row').length;
  assert.equal(rows(), 1, 'a source that can not be read is off the list');
  assert.match(dialog.body.querySelector('.h-workspace-editor-missing').textContent, /Gone/);
  // the same name as another workspace: a warning, no error
  const same = dialog.body.querySelector('.h-edit-same-name');
  assert.equal(same.hidden, false);
  const name = dialog.body.querySelector('input');
  name.value = 'Lakes';
  name.dispatchEvent(new Event('input', { bubbles: true }));
  assert.equal(same.hidden, true);
  await press('Clear all');
  question.buttons.at(-1).onClick();
  await flush();
  assert.equal(rows(), 1, 'cancelled');
  await press('Clear all');
  question.buttons[0].onClick();
  for (let i = 0; i < 5; i += 1) await flush();
  assert.equal(hint(), '');
  await press('Select Query Sources');
  assert.equal(hint(), 'Query Sources will be visible for: Historians (1: Source 5); everyone (1)');
  await press('Clear all');
  question.buttons[0].onClick();
  for (let i = 0; i < 5; i += 1) await flush();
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
  assert.deepEqual(saved.settings.items, [{ folder: 'Places', children: [{ kind: 'source', id: 1, title: 'Source 1' }] },
    { kind: 'source', id: 3, title: 'Source 3' }], 'nothing selected: on top');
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

test('Selected: the rows of Query Sources with a cross, a search above more than 12, at most 21', async (t) => {
  const { showMsgErr, showMsgFlash } = HMsg;
  t.after(() => { Object.assign(HMsg, { showMsgErr, showMsgFlash }); });
  const messages = [];
  HMsg.showMsgErr = (text) => messages.push(text);
  HMsg.showMsgFlash = () => {};
  const store = new Map();
  const workspace = new ExplorerWorkspace({ database: 'db', storage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) } });
  const application = Object.assign(Object.create(ExplorerApplication.prototype), {
    workspace, canEditRecordType: () => true, _syncWorkspaceMap: async () => {},
    getQuerySources: () => [{ id: 1, title: 'New name', hasRules: true, ownerGroupId: 2 }],
    workspaces: { items: () => Array.from({ length: 30 }, (_, index) => ({ key: `source:${index + 1}`, id: index + 1, title: `S${index + 1}` })) }
  });
  application.addDataSourceToWorkspace({ reference: { type: 'source', id: 1 } }, { title: 'Old name' });
  const panel = new ExplorerControlPanel({ application });
  let built = panel._buildWorkspacePanel();
  assert.equal(built.querySelector('.h-explorer-source-title').textContent, 'New name');
  assert.deepEqual(built.querySelectorAll('.h-explorer-filter-edit').map((button) => button.title), ['Edit Query Source', 'Remove from Selected']);
  assert.equal(built.querySelector('.h-filter-search'), null);

  assert.equal(await application.copyWorkspaceToSelected(8), SELECTED_LIMIT - 1);
  assert.match(messages.pop(), /Not added: 9\. Selected can have at most 21/);
  built = panel._buildWorkspacePanel();
  assert.ok(built.querySelector('.h-filter-search'));
  assert.equal(built.querySelector('.h-filter-section'), null, 'no sections by owner');
  assert.equal(application.addDataSourceToWorkspace({ reference: { type: 'source', id: 40 } }), null);
  assert.equal(messages.length, 1);
  assert.ok(application.addDataSourceToWorkspace({ reference: { type: 'source', id: 2 } }), 'one of the list can be set again');
  built.querySelectorAll('.h-explorer-filter-edit')[1].click();
  assert.equal(workspace.list().length, SELECTED_LIMIT - 1);
});

test('search above a saved workspace only with more than 12 sources; names of the other items', async () => {
  const { manager } = await setup();
  const sources = Array.from({ length: 13 }, (_, index) => ({ id: index + 1, title: `S${index + 1}` }));
  manager.getSource = (id) => sources.find((item) => item.id === id) || null;
  const application = Object.assign(Object.create(ExplorerApplication.prototype), {
    workspaces: manager, querySources: { list: () => sources }, _dbDefs: { dbconst: () => 50 }
  });
  const panel = new ExplorerControlPanel({ application });
  const searchOf = (count) => {
    manager.workspaces[0].settings = workspaceSettings({ search: true, items: sources.slice(0, count).map((item) => ({ kind: 'source', id: item.id })) });
    return panel._buildSavedWorkspacePanel('8').querySelector('.h-filter-search');
  };
  assert.equal(searchOf(12), null);
  assert.ok(searchOf(13));
  assert.equal(application._otherNames(50, 13).length, 12);
  assert.deepEqual(application._otherNames(138, 8), []);
  assert.equal(application._otherNames(138, 77), null, 'another Presentation set');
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

test('a new Query Source goes to the current workspace, in each way it is saved', async (t) => {
  const { showMsgErr, showMsgFlash } = HMsg;
  t.after(() => { Object.assign(HMsg, { showMsgErr, showMsgFlash }); });
  const flashes = [];
  const errors = [];
  HMsg.showMsgFlash = (text) => flashes.push(text);
  HMsg.showMsgErr = (text) => errors.push(text);
  const { manager, options } = await setup();
  const saved = [];
  let refuse = false;
  let recordId = 5;
  const application = Object.assign(Object.create(ExplorerApplication.prototype), {
    workspaces: manager,
    userGroups: { data: { currentUserId: 2, groups: [] } },
    apiClient: { ...options.apiClient, request: async (path, { body }) => {
      if (refuse) throw new Error('refused');
      saved.push(JSON.parse(body.details[1180][0]).items.map((item) => item.id).at(-1));
      return {};
    } },
    recordEditing: { quickEditQuerySource: async () => ({ saved: true, recordId }) },
    querySources: { load: async () => [], get: () => ({ title: 'Five' }) },
    canEditRecordType: () => true,
    canSaveSources: () => true,
    saveDatasourceAsSource: async () => ({ saved: true, recordId }),
    _currentQuerySourcePanel: () => null,
    _sourceDefaults: () => ({}),
    _unsavedSettings: () => [],
    _querySourceSaved: async () => null,
    _ensureDbDefs: async () => ({ dbconst: (code) => ({ ...IDS, DT_QUERY_STRING: 77, TRM_NO: 901, TRM_YES: 902 })[code] || 0 })
  });
  const draft = { title: 'Five', request: { q: [{ t: '4' }] } };
  const ways = [() => application.editCurrentQuerySource(draft), () => application._saveQuerySourceDraft(draft),
    () => application.saveSelectionAsSource([1, 2])];
  const all = async () => { for (const way of ways) assert.equal((await way()).saved, true, errors.join()); };
  await all();
  assert.deepEqual(errors, []);
  assert.deepEqual(saved, [], 'All Query Sources: only saved');
  manager.setCurrent(8);
  await all();
  assert.deepEqual(saved, [5, 5, 5]);
  assert.deepEqual(flashes, Array(3).fill('Added to workspace: Towns'));
  // an update; one that is in the workspace already
  await application._saveQuerySourceDraft(draft, 5);
  await application.editCurrentQuerySource({ ...draft, reference: { type: 'source', id: 5 } });
  recordId = 3;
  await all();
  assert.equal(saved.length, 3);
  recordId = 5;
  refuse = true;
  await all();
  assert.deepEqual(errors, Array(3).fill('refused'));
  application.canEditWorkspace = () => false;
  await all();
  assert.equal(errors.length, 3, 'without the right nothing is tried');
});
