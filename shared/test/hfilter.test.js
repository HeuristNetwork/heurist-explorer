/**
 * @file hfilter.test.js
 * @brief HFilter (plan 27b §11.3): the pane rule, the list modes, running a filter and the
 *        Filter Form of a parameterized one.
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
import { installFakeDom } from './helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
const { HFilter } = await import('../src/widgets/filter/HFilter.js');

const items = [{ key: 'filter:1', title: 'One' }, { key: 'source:2', title: 'Two' }];

test('a pane for several filters or one parameterized filter only', () => {
  assert.equal(HFilter.needsPane([]), false);
  assert.equal(HFilter.needsPane([items[0]]), false);
  assert.equal(HFilter.needsPane([items[0]], () => true), true);
  assert.equal(HFilter.needsPane(items), true);
});

test('buttons: choosing one runs its DataSource; one item has no list', async () => {
  const runs = [];
  const host = document.createElement('div');
  const widget = new HFilter().attach(host, {
    items,
    resolve: async (item) => ({ title: item.title, request: { q: [{ ids: item.key }] } }),
    onRun: (source) => runs.push(source.request.q[0].ids)
  }).render();
  assert.equal(host.querySelectorAll('.h-filter-item').length, 2);
  assert.equal(await widget.select('source:2'), true);
  assert.deepEqual(runs, ['source:2']);
  const chosen = [...host.querySelectorAll('.h-filter-item')].find((button) => button.dataset.key === 'source:2');
  assert.equal(chosen.classList.contains('is-selected'), true);
  assert.equal(await widget.select('missing'), false);

  const single = document.createElement('div');
  new HFilter().attach(single, { items: [items[0]], resolve: async () => null, onRun: () => {} }).render();
  assert.equal(single.querySelector('.h-filter-buttons'), null);
});

test('select mode, and an unreadable filter is reported', async () => {
  const errors = [];
  const host = document.createElement('div');
  const widget = new HFilter().attach(host, {
    items, mode: 'select', resolve: async () => null, onRun: () => assert.fail('not run'),
    onError: (error) => errors.push(error.message)
  }).render();
  assert.ok(host.querySelector('select.h-filter-select'));
  assert.equal(await widget.select('filter:1'), false);
  assert.equal(errors.length, 1);
});

test('a parameterized filter: its form instead of the list, Close shows the list again', async () => {
  // "Don't search when the form is empty": the form does not search on open (2026-12-01)
  const resolve = async (item) => ({ title: item.title, request: { q: [{ t: '10' }, { 'f:1': '$X1$' }] },
    presentation: { filterForm: { settings: { skipEmptySearch: true } } } });
  const host = document.createElement('div');
  const widget = new HFilter().attach(host, { items, resolve, onRun: () => assert.fail('not run') }).render();
  assert.equal(await widget.select('filter:1'), true);
  assert.equal(host.children[0].classList.contains('h-filter-form-host'), true);
  assert.equal(host.querySelector('.h-filter-form-host').hidden, false);
  // the list is hidden while the form is open (2026-10-31)
  assert.equal(host.children[1].hidden, true);
  const close = [...host.querySelector('.h-filter-form-host').querySelectorAll('button')].find((button) => button.textContent.includes('Close'));
  assert.ok(close);
  close.click();
  await new Promise((resolveTick) => setTimeout(resolveTick, 0));
  assert.equal(host.querySelector('.h-filter-form-host').hidden, true);
  assert.equal(host.children[1].hidden, false);

  const single = document.createElement('div');
  const alone = new HFilter().attach(single, { items: [items[0]], resolve, onRun: () => {} }).render();
  assert.equal(await alone.select('filter:1'), true);
  assert.equal([...single.querySelectorAll('button')].some((button) => button.textContent.includes('Close')), false);
});

test('Filter Form search on open and Reset (2026-12-01): unless "Do not search when the form is empty"', async () => {
  const runs = [];
  const resolve = async () => ({ title: 'People', request: { q: [{ t: '10' }, { 'f:1': '$X1$' }] } });
  const host = document.createElement('div');
  const widget = new HFilter().attach(host, { items: [items[0]], resolve, onRun: (source) => runs.push(source.request.q) }).render();
  assert.equal(await widget.showSingle(), true);
  assert.equal(runs.length, 1, 'searched on open with the empty form');
  widget.form.setValues({ X1: 'Paris' });
  const reset = [...host.querySelectorAll('button')].find((button) => button.textContent.includes('Reset'));
  reset.click();
  assert.equal(runs.length, 2, 'searched again on Reset');
  assert.equal(widget.form.getValues().X1 ?? '', '');
  // the page already asks for a search: no search on open
  const other = new HFilter().attach(document.createElement('div'), { items: [items[0]], resolve, onRun: (source) => runs.push(source.request.q) }).render();
  assert.equal(await other.showSingle({ autoSearch: false }), true);
  assert.equal(runs.length, 2);
  // skipEmptySearch: neither on open nor on Reset
  const skip = async () => ({ title: 'People', request: { q: [{ t: '10' }, { 'f:1': '$X1$' }] },
    presentation: { filterForm: { settings: { skipEmptySearch: true } } } });
  const quiet = document.createElement('div');
  const third = new HFilter().attach(quiet, { items: [items[0]], resolve: skip, onRun: () => assert.fail('not run') }).render();
  assert.equal(await third.showSingle(), true);
  [...quiet.querySelectorAll('button')].find((button) => button.textContent.includes('Reset')).click();
});

test('showSource (Saved filter, plan 27j): the form of a source that is not an item, filled in; no parameters: run', async () => {
  const runs = [];
  const host = document.createElement('div');
  const widget = new HFilter().attach(host, { items, resolve: async () => null, onRun: (source) => runs.push(source.request.q) }).render();
  const source = { title: 'People', request: { q: [{ t: '10' }, { 'f:1': '$X1$' }] }, presentation: {} };
  assert.equal(await widget.showSource(source, { X1: 'Paris' }), true);
  assert.equal(host.querySelector('.h-filter-form-host').hidden, false);
  assert.deepEqual(widget.form.getValues().X1, 'Paris');
  // the form searches the given values at once (2026-12-01)
  assert.equal(runs.length, 1);
  assert.equal(await widget.showSource({ request: { q: [{ t: '10' }] } }), true);
  assert.deepEqual(runs.at(-1), [{ t: '10' }]);
  assert.equal(await widget.showSource(null), false);
});

test('Stop (plan 27l §4): shown after a short delay while requests run, stops them all', async () => {
  const { RequestMonitor } = await import('../src/api/RequestMonitor.js');
  const { STOP_DELAY } = await import('../src/widgets/filter/HFilter.js');
  const monitor = new RequestMonitor({ source: 'page' });
  let aborted = 0;
  monitor.abortAll = () => { aborted += 1; return []; };
  let running = 0;
  Object.defineProperty(monitor, 'inFlightCount', { get: () => running });
  const host = document.createElement('div');
  const widget = new HFilter().attach(host, { items, resolve: async () => null, onRun: () => {}, requestMonitor: monitor }).render();
  const stop = host.querySelector('.h-filter-stop');
  assert.ok(stop);
  assert.equal(stop.hidden, true);
  assert.equal(host.classList.contains('is-loading'), false);
  running = 1;
  monitor.dispatchEvent(new Event('change'));
  assert.equal(stop.hidden, true, 'not at once');
  await new Promise((resolve) => setTimeout(resolve, STOP_DELAY + 20));
  assert.equal(stop.hidden, false);
  assert.ok(host.classList.contains('is-loading'), 'the loading veil (review 2026-11-16)');
  stop.dispatchEvent(new Event('click'));
  assert.equal(aborted, 1);
  assert.equal(stop.hidden, true);
  running = 0;
  monitor.dispatchEvent(new Event('change'));
  await widget.destroy();

  const bare = document.createElement('div');
  new HFilter().attach(bare, { items, resolve: async () => null, onRun: () => {} }).render();
  assert.equal(bare.querySelector('.h-filter-stop'), null, 'no monitor: no Stop');
});

test('mark and showSource with a key: the item of a Saved filter of the page URL is marked (plan 27l §3)', async () => {
  const host = document.createElement('div');
  const widget = new HFilter().attach(host, { items, resolve: async () => null, onRun: () => {} }).render();
  widget.mark('source:2');
  assert.equal(widget.selectedKey, 'source:2');
  widget.mark('other');
  assert.equal(widget.selectedKey, null);
  const runs = [];
  widget.options.onRun = (source) => runs.push(source);
  await widget.showSource({ request: { q: { t: '10' } } }, {}, { key: 'filter:1' });
  assert.equal(widget.selectedKey, 'filter:1');
  assert.equal(runs.length, 1, 'no parameters: run at once');
});

test('one filter on a website page: one button, or its Filter Form at once (showSingle)', async () => {
  const runs = [];
  const plain = document.createElement('div');
  const button = new HFilter().attach(plain, {
    items: [items[0]],
    resolve: async () => ({ request: { q: [{ t: '10' }] } }),
    onRun: (source) => runs.push(source.request.q)
  }).render();
  assert.equal(plain.querySelector('.h-filter-buttons'), null);
  assert.equal(await button.showSingle(), true);
  assert.equal(plain.querySelectorAll('.h-filter-item').length, 1);
  assert.equal(runs.length, 0, 'not run before it is chosen');
  assert.equal(await button.showSingle(), false, 'shown once');

  const parameterized = document.createElement('div');
  const form = new HFilter().attach(parameterized, {
    items: [items[1]],
    resolve: async () => ({ request: { q: [{ title: '$NAME$' }] }, presentation: { filterForm: null } }),
    onRun: () => {}
  }).render();
  assert.equal(await form.showSingle(), true);
  assert.equal(parameterized.querySelector('.h-filter-form-host').hidden, false);
  assert.equal(parameterized.querySelector('.h-filter-buttons'), null, 'the form alone');

  const several = new HFilter().attach(document.createElement('div'), { items, resolve: async () => null, onRun: () => {} }).render();
  assert.equal(await several.showSingle(), false);
});

test('sections by owner, search, rows and selection of the host (plan 21b)', async () => {
  const host = document.createElement('div');
  const collapsed = new Set(['5']);
  const picked = [];
  const list = [{ key: 'source:1', title: 'Towns', ownerGroupId: 5, ownerName: 'Historians' }, { key: 'source:2', title: 'Rivers', ownerGroupId: 0 },
    { key: 'source:3', title: 'Abbeys', ownerGroupId: 5, ownerName: 'Historians' }];
  const widget = new HFilter().attach(host, { items: list, mode: 'list', group: true, search: true, collapsed,
    onSelect: (item) => picked.push(item.key) }).render();
  const sections = () => [...host.querySelectorAll('.h-filter-section')];
  assert.deepEqual(sections().map((item) => item.querySelector('.h-filter-section-name').textContent), ['Historians', 'Everyone']);
  assert.deepEqual([...sections()[0].querySelectorAll('.h-filter-item')].map((item) => item.textContent), ['Towns', 'Abbeys'], 'the given order');
  assert.equal(sections()[0].open, false);
  assert.equal(await widget.select('source:3'), true);
  assert.deepEqual(picked, ['source:3']);
  const search = host.querySelector('.h-filter-search');
  search.value = 'abb';
  search.dispatchEvent(new Event('input'));
  assert.deepEqual([...host.querySelectorAll('.h-filter-item')].map((item) => item.textContent), ['Abbeys']);
  assert.equal(sections()[0].open, true, 'a search opens the sections');
  assert.equal(host.querySelector('.h-filter-item').classList.contains('is-selected'), true);
  widget.setItems([]);
  assert.ok(host.querySelector('.h-filter-empty'));

  const select = document.createElement('div');
  new HFilter().attach(select, { items: list, mode: 'select', group: true, search: true }).render();
  assert.equal(select.querySelectorAll('optgroup').length, 2);
  assert.equal(select.querySelector('.h-filter-search'), null);

  const rows = document.createElement('div');
  new HFilter().attach(rows, { items: [list[0]], mode: 'list', showAlways: true,
    renderItem: (item) => Object.assign(document.createElement('div'), { className: 'row', textContent: item.title }) }).render();
  assert.equal(rows.querySelectorAll('.row').length, 1);
});

test('filter by kind beside the search (plan 21b, review 1)', () => {
  const host = document.createElement('div');
  const items = [{ key: 'source:1', title: 'Towns', hasGeo: true }, { key: 'source:2', title: 'Wars', hasGeo: true, hasTime: true }, { key: 'source:3', title: 'Words' }];
  const titles = () => [...host.querySelectorAll('.h-filter-item')].map((item) => item.textContent);
  const widget = new HFilter().attach(host, { items, mode: 'list', search: true, kindFilter: true, kinds: ['geo'] }).render();
  assert.ok(host.querySelector('.h-filter-kinds'));
  assert.deepEqual(titles(), ['Towns', 'Wars']);
  widget.kinds = ['geo', 'time'];
  widget.setItems(items);
  assert.deepEqual(titles(), ['Wars']);
  const plain = document.createElement('div');
  new HFilter().attach(plain, { items, mode: 'list', search: true, kinds: ['geo'] }).render();
  assert.equal(plain.querySelectorAll('.h-filter-item').length, 3);
});

test('tree: folders of a workspace, without empty ones; a search opens them (plan 21b, phase E)', async () => {
  const host = document.createElement('div');
  const items = [{ key: 'source:1', title: 'Towns' }, { key: 'source:2', title: 'Rivers' }, { key: 'source:3', title: 'Wars' }];
  const tree = [{ key: 'folder:1', folder: 'Places', children: [{ key: 'folder:2', folder: 'Water', children: [{ key: 'source:2' }] }, { key: 'source:1' }] },
    { key: 'folder:3', folder: 'Gone', children: [{ key: 'source:99' }] }, { key: 'source:3' }];
  const picked = [];
  new HFilter().attach(host, { items, tree, mode: 'tree', group: true, search: true, collapsed: new Set(['folder:1']),
    onSelect: (item) => picked.push(item.key) }).render();
  const folders = () => [...host.querySelectorAll('.h-filter-folder')].map((item) => [item.querySelector('.h-filter-section-name').textContent,
    item.querySelector('.h-filter-section-count').textContent, item.open]);
  const titles = () => [...host.querySelectorAll('.h-filter-item')].map((item) => item.textContent);
  assert.deepEqual(folders(), [['Places', '2', false], ['Water', '1', true]]);
  assert.deepEqual(titles(), ['Rivers', 'Towns', 'Wars']);
  host.querySelector('.h-filter-item').click();
  assert.deepEqual(picked, ['source:2']);
  const search = host.querySelector('.h-filter-search');
  search.value = 'riv';
  search.dispatchEvent(new Event('input'));
  assert.deepEqual(folders(), [['Places', '1', true], ['Water', '1', true]]);
  assert.deepEqual(titles(), ['Rivers']);
});
