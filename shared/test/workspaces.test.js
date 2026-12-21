/**
 * @file workspaces.test.js
 * @brief Workspaces (plan 21b): settings, list, save, and the items a visitor sees.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { hasWorkspaces, listWorkspaces, loadWorkspace, saveWorkspace, storedWorkspace, workspaceSettings } from '../src/data/workspaces.js';
import { addNodes, insertNodes, canMoveNode, moveNode, removeNode, storedTree, workspaceTree } from '../src/data/workspaceTree.js';
import { availableFilterItems, querySourceInfo, storedCmsFilterWidget } from '../src/site/cmsFilterWidget.js';

const IDS = { RT_PRESENTATION_SET: 138, DT_NAME: 1, DT_CONFIGURATION: 1180, DT_PRESENTATION_TYPE: 1200, TRM_PRESENTATION_WORKSPACE: 900 };
const dbdefs = { dbconst: (code) => IDS[code] || 0 };

test('settings: query sources only, a list by default, JSON text or nothing', () => {
  const settings = workspaceSettings(JSON.stringify({
    items: [{ kind: 'source', id: 2, title: 'B' }, { kind: 'filter', id: 3 }, { kind: 'source', id: 1, title: 'A' }],
    active: 'source:1', group: true, search: true, preset: 7
  }));
  assert.deepEqual(settings.items.map((item) => item.key), ['source:2', 'source:1'], 'the stored order');
  assert.deepEqual([settings.mode, settings.active, settings.group, settings.search], ['list', 'source:1', true, true]);
  assert.equal('preset' in settings, false);
  assert.deepEqual(workspaceSettings('{bad').items, []);
  assert.deepEqual(storedWorkspace({ items: [{ kind: 'source', id: 1, title: 'A' }], mode: 'select', search: true }),
    { items: [{ kind: 'source', id: 1, title: 'A' }], mode: 'select' }, 'no search above a select');
  assert.deepEqual(storedCmsFilterWidget({ preset: 5, items: [{ kind: 'source', id: 1 }] }), { preset: 5 });
});

test('list, one, and none without the term of the database', async () => {
  const calls = [];
  const apiClient = { get: async (path, { query }) => {
    calls.push(query.q);
    return { records: [
      { rec_ID: '8', rec_Title: 'x', rec_NonOwnerVisibility: 'public', rec_OwnerUGrpID: '5', rec_OwnerName: 'Historians', details: { 1: ['fre:Villes', 'Towns'], 1180: ['{"items":[{"kind":"source","id":12}]}'] } },
      { rec_ID: '9', rec_Title: 'Archive', rec_NonOwnerVisibility: 'viewable', details: {} }] };
  } };
  const list = await listWorkspaces({ apiClient, dbdefs });
  assert.deepEqual(list.map((item) => [item.id, item.title, item.public, item.settings.items.length]), [[9, 'Archive', false, 0], [8, 'Towns', true, 1]]);
  assert.deepEqual(list.map((item) => [item.ownerGroupId, item.ownerName]), [[null, ''], [5, 'Historians']]);
  assert.deepEqual(calls[0], [{ t: '138' }, { 'f:1200': '900' }]);
  assert.equal((await loadWorkspace(8, { apiClient, dbdefs })).title, 'Towns');
  assert.equal(await loadWorkspace(10, { apiClient, dbdefs }), null);
  const without = { dbconst: (code) => (code === 'TRM_PRESENTATION_WORKSPACE' ? 0 : IDS[code]) };
  assert.equal(hasWorkspaces(without), false);
  assert.deepEqual(await listWorkspaces({ apiClient: null, dbdefs: without }), []);
});

test('save: POST of a public new one, PATCH keeps the translations of the name', async () => {
  const calls = [];
  const apiClient = {
    post: async (path, { body }) => { calls.push(['POST', path, body]); return { records: [{ rec_ID: '20' }] }; },
    request: async (path, { method, body }) => { calls.push([method, path, body]); return { records: [{ rec_ID: '8' }] }; }
  };
  const settings = { items: [{ kind: 'source', id: 12, title: 'T' }], mode: 'list' };
  assert.equal(await saveWorkspace({ id: 0, title: ' New ', settings }, { apiClient, dbdefs }), 20);
  assert.equal(calls[0][1], '/presentation/0');
  assert.equal(calls[0][2].rec_NonOwnerVisibility, 'public');
  assert.deepEqual(calls[0][2].details[1], ['New']);
  assert.deepEqual(calls[0][2].details[1200], [900]);
  assert.equal(await saveWorkspace({ id: 8, title: 'Cities', names: ['Towns', 'fre:Villes'], settings }, { apiClient, dbdefs }), 8);
  assert.deepEqual(calls[1].slice(0, 2), ['PATCH', '/presentation/8']);
  assert.deepEqual(calls[1][2].details[1], ['Cities', 'fre:Villes']);
});

test('items of a visitor: deleted sources left out, current names and owners', async () => {
  const apiClient = { get: async () => ({ records: [{ rec_ID: '12', rec_OwnerUGrpID: '5', rec_OwnerName: 'Historians',
    rec_NonOwnerVisibility: 'public', details: { 1: ['Towns', 'fre:Villes'] } }] }) };
  const info = await querySourceInfo(apiClient, [12, 13], 1);
  const items = availableFilterItems([{ key: 'source:13', kind: 'source', id: 13, title: 'Gone' },
    { key: 'source:12', kind: 'source', id: 12, title: 'Old' }, { key: 'filter:4', kind: 'filter', id: 4, title: 'F' }], info, 'fre');
  assert.deepEqual(items.map((item) => [item.key, item.title, item.ownerGroupId]), [['source:12', 'Villes', 5], ['filter:4', 'F', 4]]);
  assert.equal(items[0].ownerName, 'Historians');
});

test('folders (phase E): kept in every mode, all sources flat in the order shown, each once', () => {
  const items = [{ folder: 'Places', children: [{ kind: 'source', id: 2, title: 'B' }, { folder: 'Empty', children: [] }] },
    { kind: 'source', id: 1, title: 'A' }, { kind: 'source', id: 2, title: 'B' }, { folder: ' ', children: [{ kind: 'source', id: 3, title: 'C' }] }];
  const settings = workspaceSettings({ items, mode: 'tree', group: true, search: true, active: 'source:2' });
  assert.deepEqual(settings.items.map((item) => item.id), [2, 1, 3]);
  assert.deepEqual([settings.mode, settings.group, settings.active], ['tree', false, 'source:2']);
  const stored = [items[0], items[1], items[3].children[0]];
  assert.deepEqual(storedWorkspace(settings), { items: stored, active: 'source:2', mode: 'tree', search: true });
  assert.deepEqual(storedWorkspace({ ...settings, mode: 'list' }).items, stored);
  assert.deepEqual(workspaceSettings(storedWorkspace(settings)), settings);
});

test('folders: move, remove and add', () => {
  const nodes = workspaceTree([{ folder: 'A', children: [{ folder: 'B', children: [{ kind: 'source', id: 1 }] }] }, { kind: 'source', id: 2 }]);
  const name = (item) => (item.folder ? { [item.folder]: item.children.map(name) } : item.id);
  const shape = (list) => storedTree(list).map(name);
  assert.deepEqual(shape(moveNode(nodes, 'source:2', 'folder:2', 'inside')), [{ A: [{ B: [1, 2] }] }]);
  assert.deepEqual(shape(moveNode(nodes, 'source:1', 'folder:1', 'before')), [1, { A: [{ B: [] }] }, 2]);
  assert.deepEqual(shape(moveNode(nodes, 'folder:2', 'source:2', 'after')), [{ A: [] }, 2, { B: [1] }]);
  assert.equal(canMoveNode(nodes, 'folder:1', 'folder:2', 'inside'), false, 'not into its own folder');
  assert.equal(canMoveNode(nodes, 'folder:1', 'source:1', 'after'), false);
  assert.equal(canMoveNode(nodes, 'source:1', 'source:2', 'inside'), false, 'only a folder has content');
  assert.deepEqual(shape(removeNode(nodes, 'folder:2')), [{ A: [1] }, 2], 'the content stays');
  assert.deepEqual(shape(addNodes(nodes, workspaceTree([{ kind: 'source', id: 5 }]), 'folder:1')), [{ A: [{ B: [1] }, 5] }, 2]);
  const folder = [{ key: 'folder:9', folder: 'N', children: [] }];
  assert.deepEqual(shape(insertNodes(nodes, folder, 'source:1')), [{ A: [{ B: [{ N: [] }, 1] }] }, 2]);
  assert.deepEqual(shape(insertNodes(nodes, folder)), [{ N: [] }, { A: [{ B: [1] }] }, 2], 'on top');
  assert.deepEqual(shape(nodes), [{ A: [{ B: [1] }] }, 2], 'the given nodes are not changed');
});
