/**
 * @file cmsEdit.test.js
 * @brief Editable website document of the CMS designer (plan 27c §7): parsing, tree, insert, move with the
 *        no-recursion rule, remove without orphans, copy structure / copy all, paste, styles, translations.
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
import {
  CmsRecordDocument, cmsPageStarter, newCmsId, parseCmsHtml, serializeCmsHtml
} from '../src/site/cmsEdit.js';
import { checkCmsDocument, parseCmsConfig } from '../src/site/cmsDocument.js';

const CONTENT = '<div data-h-node="g1" data-h-control="group" data-h-style="columns2">'
  + '<div data-h-node="t1" data-h-text=""><p>One &amp; <b>two</b></p></div>'
  + '<div data-h-node="t2" data-h-text=""><p>Three</p></div></div>'
  + '<div data-h-node="m1" data-h-instance="i1"><p>This page needs JavaScript.</p></div>'
  + '<!-- note --><p>plain <br>text</p>';

const CONFIG = JSON.stringify({
  schema: 'heurist-cms/4',
  instances: { i1: { kind: 'module', type: 'map', configVersion: 1, settings: { a: 1 }, state: null } },
  styles: { nodes: { t1: { padding: '4px' }, m1: { height: '300px' } }, presets: { columns2: { label: 'Two columns', display: 'grid' } } }
});

function documentOf() {
  return new CmsRecordDocument({ parts: { content: CONTENT }, config: CONFIG, translations: { fre: { t1: '<p>Un</p>', t2: '<p>Trois</p>' } } });
}

test('tabs (plan 27k §3): orientation and style as attributes, defaults not written', () => {
  const doc = documentOf();
  const tabs = doc.insertElement('content', 'tabs', { id: null, position: 'inside' });
  assert.deepEqual(doc.tabsLook(tabs), { orientation: 'horizontal', style: 'tabs', colors: '' });
  assert.equal(doc.tabsLook('g1'), null, 'a group is not tabs');
  assert.equal(doc.setTabsLook(tabs, { orientation: 'vertical', style: 'pills' }), true);
  assert.deepEqual(doc.tabsLook(tabs), { orientation: 'vertical', style: 'pills', colors: '' });
  // plan 27n §7: colours of the tabs
  assert.equal(doc.setTabsLook(tabs, { orientation: 'vertical', style: 'pills', colors: 'inverted' }), true);
  assert.match(doc.html('content'), /data-h-colors="inverted"/);
  assert.equal(doc.setTabsLook(tabs, { orientation: 'vertical', style: 'pills', colors: 'red' }), true, 'an unknown value removes it');
  assert.doesNotMatch(doc.html('content'), /data-h-colors/);
  assert.match(doc.html('content'), /data-h-orientation="vertical"/);
  assert.match(doc.html('content'), /data-h-item-style="pills"/);
  assert.equal(doc.setTabsLook(tabs, { orientation: 'vertical', style: 'pills' }), false, 'no change');
  assert.equal(doc.setTabsLook(tabs, { orientation: 'horizontal', style: 'evil' }), true);
  assert.doesNotMatch(doc.html('content'), /data-h-orientation|data-h-item-style/, 'defaults and unknown values remove the attributes');
  assert.equal(doc.setTabsLook('g1', { orientation: 'vertical' }), false);
});

test('element names (plan 27n §9): mask, label name · type, list of named elements', () => {
  const doc = documentOf();
  const tabs = doc.insertElement('content', 'tabs', { id: null, position: 'inside' });
  assert.equal(doc.name(tabs), '');
  assert.equal(doc.setName(tabs, 'more info'), false, 'a space is refused');
  assert.equal(doc.setName(tabs, 'more-info'), true);
  assert.equal(doc.setName(tabs, 'more-info'), false, 'no change');
  assert.match(doc.html('content'), /data-h-name="more-info"/);
  const item = doc.tree('content').find((entry) => entry.id === tabs);
  assert.equal(item.name, 'more-info');
  assert.equal(item.label, 'more-info · tabs');
  assert.deepEqual(doc.names().find((entry) => entry.id === tabs), { id: tabs, name: 'more-info', part: 'content', type: 'tabs', popup: false });
  assert.equal(doc.setName(tabs, ''), true);
  assert.doesNotMatch(doc.html('content'), /data-h-name/);
  assert.equal(doc.names().length, 0);
});

test('parse and serialize keep the HTML (text blocks and hosts as they are)', () => {
  assert.equal(serializeCmsHtml(parseCmsHtml(CONTENT)), CONTENT);
  const tolerant = serializeCmsHtml(parseCmsHtml('<div data-h-node="a"><img src="x.png"><span>open'));
  assert.equal(tolerant, '<div data-h-node="a"><img src="x.png"><span>open</span></div>');
  assert.equal(serializeCmsHtml(parseCmsHtml('<p title="a &quot;b&quot;">x</p>')), '<p title="a &quot;b&quot;">x</p>');
});

test('tree: nodes with kinds, labels, presets and configured instances', () => {
  const tree = documentOf().tree('content');
  assert.deepEqual(tree.map((item) => [item.id, item.kind]), [['g1', 'control'], ['m1', 'instance']]);
  assert.equal(tree[0].preset, 'columns2');
  assert.deepEqual(tree[0].children.map((item) => item.label), ['One & two', 'Three']);
  // the name of the type (review 27n §21.3)
  assert.equal(tree[1].label, 'Map');
  const doc = documentOf();
  const social = doc.insertElement('content', 'social', { id: null, position: 'inside' });
  assert.equal(doc.tree('content').find((item) => item.id === social).label, 'Social media', 'not actionmenu (§21.4)');
  const data = doc.insertElement('content', 'data', { id: null, position: 'inside' });
  assert.equal(doc.tree('content').find((item) => item.id === data).label, 'Result');
  // a new menu: Auto orientation
  const menu = doc.insertElement('content', 'menu', { id: null, position: 'inside' });
  assert.deepEqual(doc.instance(doc.tree('content').find((item) => item.id === menu).instance).settings, { orientation: 'auto' });
  assert.equal(tree[1].configured, true);
});

test('insert: elements of the picker go into a container or after a node', () => {
  const doc = documentOf();
  const tabs = doc.insertElement('content', 'tabs', { id: null, position: 'inside' });
  const tabsItem = doc.tree('content').find((item) => item.id === tabs);
  assert.equal(tabsItem.control, 'tabs');
  assert.deepEqual(tabsItem.children.map((item) => item.label), ['group: Tab 1', 'group: Tab 2']);
  const text = doc.insertElement('content', 'text', { id: 't1', position: 'after' });
  assert.deepEqual(doc.tree('content')[0].children.map((item) => item.id), ['t1', text, 't2']);
  const map = doc.insertElement('content', 'data', { id: 'g1', position: 'inside' });
  const host = doc.tree('content')[0].children.at(-1);
  assert.equal(host.id, map);
  assert.equal(host.configured, false, 'a new module is not configured');
  assert.deepEqual(doc.instance(host.instance), { kind: 'module', type: 'data', configVersion: 1, settings: {}, state: null });
  const menu = doc.insertElement('content', 'menu', { id: null, position: 'inside' });
  assert.deepEqual(doc.nodeStyle(menu), { 'min-height': '0' }, 'a widget host is not given the module min-height');
  // the email form (plan 27h): a widget written by the server
  const email = doc.insertElement('content', 'email', { id: null, position: 'inside' });
  const emailItem = doc.tree('content').find((item) => item.id === email);
  assert.equal(doc.instance(emailItem.instance).type, 'email');
  assert.equal(doc.instance(emailItem.instance).kind, 'widget');
  assert.equal(emailItem.configured, true, 'works with its defaults: not "not configured" (review 27n §23.5)');
  assert.deepEqual(doc.nodeStyle(email), { 'min-height': '0' });
  assert.throws(() => doc.insertElement('content', 'cardinal'), /Unknown element/);
  assert.equal(doc.check().filter((issue) => issue.level === 'error').length, 0);
});

test('captions of groups: not in the tree, edited through the group, translated; new panels', () => {
  const doc = documentOf();
  const tabs = doc.insertElement('content', 'tabs', { id: null, position: 'inside' });
  const [first, second] = doc.tree('content').find((item) => item.id === tabs).children;
  assert.equal(first.children.length, 1, 'the caption of a panel is not a tree item');
  assert.ok(first.caption);
  assert.equal(doc.captionGroup(first.caption), first.id, 'a click on the caption selects the panel');
  assert.equal(doc.captionGroup(first.children[0].id), null);
  assert.deepEqual(doc.parentGroup(first.children[0].id), { id: first.id, preset: null }, 'the group of an element');
  assert.equal(doc.parentGroup(first.id), null, 'a panel is in tabs, not in a group');
  const columns = doc.insertElement('content', 'columns2', { id: null, position: 'inside' });
  const column = doc.tree('content').find((item) => item.id === columns).children[0].id;
  assert.deepEqual(doc.parentGroup(column), { id: columns, preset: 'columns2' });
  const columnStyles = JSON.parse(doc.serialize().configuration).styles.nodes;
  assert.deepEqual(columnStyles[columns], {
    display: 'grid', 'grid-template-columns': 'repeat(2, minmax(0, 1fr))', gap: '12px', narrow: { 'grid-template-columns': '1fr' }
  }, 'columns are a grid of their own, one column on narrow screens');
  assert.equal(columnStyles[column], undefined, 'the texts need no style');
  assert.equal(doc.isPanel(first.id), true);
  assert.equal(doc.setCaption(first.id, 'News & views', { fre: 'Nouvelles' }), true);
  assert.deepEqual(doc.caption(first.id), { id: first.caption, text: 'News & views', translations: { fre: 'Nouvelles' } });
  assert.match(doc.html('content'), /<h3 data-h-node="[a-z0-9]+" data-h-text="">News &amp; views<\/h3>/);
  assert.equal(doc.setCaption(first.id, ''), false, 'a panel keeps its label');
  // a plain group gets a caption (h3) and loses it with an empty text
  assert.equal(doc.caption('g1'), null);
  assert.equal(doc.isPanel('g1'), false);
  assert.equal(doc.setCaption('g1', 'Columns'), true);
  assert.equal(doc.caption('g1').text, 'Columns');
  assert.deepEqual(doc.tree('content')[0].children.map((item) => item.id), ['t1', 't2'], 'its caption is not an item');
  assert.match(doc.html('content'), /^<section data-h-node="g1" data-h-control="group" data-h-style="columns2" aria-labelledby="h-([a-z0-9]+)"><h3 data-h-node="\1" data-h-text="" id="h-\1">Columns<\/h3>/,
    'a group with a caption is a section labelled by it');
  // a pasted copy is labelled by its own caption
  const copy = doc.paste(doc.copy('g1', 'all'), 'content', { id: null, position: 'inside' });
  const copyCaption = doc.caption(copy).id;
  assert.match(doc.html('content'), new RegExp(`aria-labelledby="h-${copyCaption}"><h3 data-h-node="${copyCaption}" data-h-text="" id="h-${copyCaption}"`));
  doc.remove(copy);
  assert.equal(doc.setCaption('g1', ''), true);
  assert.equal(doc.caption('g1'), null);
  assert.match(doc.html('content'), /^<div data-h-node="g1" data-h-control="group" data-h-style="columns2">/, 'without a caption: a div again');
  assert.doesNotMatch(doc.html('content'), new RegExp(`^<section data-h-node="${first.id}"[^>]*aria-labelledby`), 'panels keep their tags');
  assert.equal(doc.setCaption('t1', 'x'), false, 'not a group');
  // + of tabs: the next panel
  const third = doc.addPanel(tabs);
  const panels = doc.tree('content').find((item) => item.id === tabs).children;
  assert.deepEqual(panels.map((item) => item.id), [first.id, second.id, third]);
  assert.equal(doc.caption(third).text, 'Tab 3');
  assert.equal(doc.addPanel('g1'), null, 'not on a group');
});

test('a group, tabs or accordion without groups left is removed', () => {
  const doc = documentOf();
  const tabs = doc.insertElement('content', 'tabs', { id: null, position: 'inside' });
  const [first, second] = doc.tree('content').find((item) => item.id === tabs).children;
  doc.remove(first.id);
  assert.ok(doc.find(tabs), 'one panel left');
  assert.equal(doc.move(second.id, { id: 'g1', position: 'inside' }), true);
  assert.equal(doc.find(tabs), null, 'the last panel moved out: the tabs are removed');
  assert.ok(doc.find(second.id), 'the moved panel stays');
  // a panel with its last group removed goes, its caption with it (and its translation)
  const accordion = doc.insertElement('content', 'accordion', { id: null, position: 'inside' });
  const panel = doc.tree('content').find((item) => item.id === accordion).children[0];
  const caption = panel.caption;
  doc.setTranslation('fre', caption, 'Section');
  doc.remove(panel.children[0].id);
  assert.ok(doc.find(panel.id), 'a text removed: the panel stays');
  const group = doc.insertElement('content', 'group', { id: panel.id, position: 'inside' });
  doc.remove(group);
  assert.equal(doc.find(panel.id), null, 'its last group removed: the empty panel is removed');
  assert.equal(doc.translation('fre', caption), '');
  assert.ok(doc.find(accordion), 'the accordion keeps its second panel');
  // removing texts never removes their group
  const other = documentOf();
  other.remove('t1');
  other.remove('t2');
  assert.ok(other.find('g1'));
});

test('move: only into controls or the root, never into itself or a descendant', () => {
  const doc = documentOf();
  assert.equal(doc.canDrop('t1', { id: 'm1', position: 'inside' }), false, 'a host takes no children');
  assert.equal(doc.canDrop('t1', { id: 't2', position: 'inside' }), false, 'a text block takes no children');
  assert.equal(doc.canDrop('g1', { id: 't1', position: 'before' }), false, 'not into its own descendants');
  assert.equal(doc.canDrop('g1', { id: 'g1', position: 'inside' }), false);
  assert.equal(doc.move('t2', { id: 't1', position: 'before' }), true);
  assert.deepEqual(doc.tree('content')[0].children.map((item) => item.id), ['t2', 't1']);
  assert.equal(doc.move('m1', { id: 'g1', position: 'inside' }), true);
  assert.deepEqual(doc.tree('content')[0].children.map((item) => item.id), ['t2', 't1', 'm1']);
  assert.equal(doc.move('t1', { id: null, position: 'inside', part: 'content' }), true);
  assert.deepEqual(doc.tree('content').map((item) => item.id), ['g1', 't1']);
});

test('remove: node styles, translations and instances go with the node', () => {
  const doc = documentOf();
  doc.remove('g1');
  doc.remove('m1');
  const { parts, configuration, translations } = doc.serialize();
  assert.equal(parts.content, '<!-- note --><p>plain <br>text</p>');
  const config = JSON.parse(configuration);
  assert.deepEqual(config.instances, {});
  assert.deepEqual(config.styles.nodes, {});
  assert.deepEqual(translations, {}, 'a language without blocks is dropped');
});

test('remove: an instance with a host in another part of the record stays', () => {
  const doc = new CmsRecordDocument({
    parts: { header: '<nav data-h-node="h" data-h-instance="menu"></nav>', content: '<div data-h-node="c" data-h-instance="menu"></div>' },
    config: { schema: 'heurist-cms/4', instances: { menu: { kind: 'widget', type: 'menu' } }, styles: {} }
  });
  doc.remove('c');
  assert.ok(doc.instance('menu'));
  assert.deepEqual(doc.partNames(), ['header', 'content']);
});

test('copy structure / copy all and paste with new ids; instances new and not configured', () => {
  const doc = documentOf();
  const all = doc.copy('g1', 'all');
  const pasted = doc.paste(all, 'content', { id: 'm1', position: 'after' });
  assert.ok(pasted && pasted !== 'g1');
  const copyItem = doc.tree('content').find((item) => item.id === pasted);
  assert.deepEqual(copyItem.children.map((item) => item.label), ['One & two', 'Three']);
  const [t1copy] = copyItem.children;
  assert.notEqual(t1copy.id, 't1');
  assert.deepEqual(doc.nodeStyle(t1copy.id), { padding: '4px' }, 'styles copied');
  assert.equal(doc.translation('fre', t1copy.id), '<p>Un</p>', 'translations copied');
  assert.equal(copyItem.preset, 'columns2');

  const structure = doc.copy('g1', 'structure');
  const second = doc.paste(structure, 'content', { id: null, position: 'inside' });
  const structureItem = doc.tree('content').find((item) => item.id === second);
  assert.deepEqual(structureItem.children.map((item) => item.label), ['Text', 'Text'], 'texts empty');
  assert.equal(doc.translation('fre', structureItem.children[0].id), '', 'no translations');

  assert.equal(doc.copy('m1'), null, 'an instance alone can not be copied');
  doc.move('m1', { id: 'g1', position: 'inside' });
  const withHost = doc.copy('g1', 'all');
  const beside = doc.paste(withHost, 'content', { id: 't1', position: 'after' });
  const tree = doc.tree('content');
  assert.equal(tree[tree.findIndex((item) => item.id === 'g1') + 1].id, beside, 'a place inside the copied node: after it, as a sibling');
  const onItself = doc.paste(withHost, 'content', { id: 'g1', position: 'inside' });
  assert.equal(doc.tree('content')[doc.tree('content').findIndex((item) => item.id === 'g1') + 1].id, onItself, 'on itself: the same');
  doc.remove(beside);
  doc.remove(onItself);
  const third = doc.paste(withHost, 'content', { id: null, position: 'inside' });
  const host = doc.tree('content').find((item) => item.id === third).children.at(-1);
  assert.notEqual(host.instance, 'i1');
  assert.deepEqual(doc.instance(host.instance), { kind: 'module', type: 'map', configVersion: 1, settings: {}, state: null });
  assert.equal(host.configured, false);
  const config = parseCmsConfig(doc.serialize().configuration).config;
  assert.deepEqual(checkCmsDocument(config, [doc.serialize().parts.content]).filter((issue) => issue.code.startsWith('duplicate')), []);
});

test('texts, translations, presets, node styles, common styles and instances', () => {
  const doc = documentOf();
  doc.setText('t2', '<p>New</p>');
  assert.equal(doc.text('t2'), '<p>New</p>');
  assert.equal(doc.setText('g1', 'x'), false, 'only text blocks');
  doc.setTranslation('ger', 't2', '<p>Neu</p>');
  assert.match(doc.html('content', 'ger'), /<p>Neu<\/p>/, 'the preview of a language');
  assert.match(doc.html('content'), /<p>New<\/p>/);
  doc.setTranslation('ger', 't2', '');
  assert.equal(doc.translation('ger', 't2'), '');
  doc.setPreset('t2', 'card');
  doc.setPreset('g1', null);
  assert.match(doc.serialize().parts.content, /data-h-node="t2" data-h-text="" data-h-style="card"/);
  assert.doesNotMatch(doc.serialize().parts.content, /columns2/);
  doc.setCssClass('t2', '  my-box   wide ');
  assert.equal(doc.cssClass('t2'), 'my-box wide', 'custom CSS classes');
  assert.match(doc.serialize().parts.content, /data-h-node="t2"[^>]* class="my-box wide"/);
  doc.setCssClass('t2', '');
  assert.equal(doc.cssClass('t2'), '');
  assert.doesNotMatch(doc.serialize().parts.content, /my-box/);
  doc.setNodeStyle('t2', { margin: '1px' });
  doc.setNodeStyle('t1', {});
  assert.deepEqual(JSON.parse(doc.serialize().configuration).styles.nodes, { m1: { height: '300px' }, t2: { margin: '1px' } });
  doc.setCommonStyles({ kinds: { text: { 'line-height': '1.4' } } });
  assert.deepEqual(doc.kinds(), { text: { 'line-height': '1.4' } });
  assert.equal(doc.presets().columns2.label, 'Two columns');
  doc.setInstance('i1', { settings: { b: 2 }, state: { q: 1 } });
  assert.deepEqual(doc.instance('i1').settings, { b: 2 });
  // records and selection (plan 27l §12): the default is not stored
  doc.setInstance('i1', { records: { from: ['own'] }, selection: false });
  assert.deepEqual(doc.instance('i1').records, { from: ['own'] });
  assert.equal(doc.instance('i1').selection, false);
  assert.deepEqual(doc.instance('i1').settings, { b: 2 });
  doc.setInstance('i1', { records: null, selection: true });
  assert.equal('records' in doc.instance('i1'), false);
  assert.equal('selection' in doc.instance('i1'), false);
  const before = doc.snapshot();
  doc.remove('t2');
  doc.restore(before);
  assert.equal(doc.text('t2'), '<p>New</p>', 'undo by snapshot');
});

test('page starters: text and column combinations', () => {
  const page = cmsPageStarter('textColumns2', 'Team <A>');
  const doc = new CmsRecordDocument({ parts: { content: page.content }, config: page.configuration });
  const tree = doc.tree('content');
  assert.deepEqual(tree.map((item) => item.kind), ['text', 'text', 'control']);
  assert.equal(tree[0].label, 'Team <A>');
  assert.equal(tree[2].preset, 'columns2');
  assert.equal(cmsPageStarter('columns3', 'X').content.match(/data-h-text/g).length, 4);
  assert.equal(doc.check().length, 0);
});

test('new ids are unique', () => {
  const used = new Set(['n000000']);
  const id = newCmsId('n', used);
  assert.match(id, /^n[a-z0-9]{6}$/);
  assert.ok(!used.has(id));
});
