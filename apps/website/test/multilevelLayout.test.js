/**
 * @file multilevelLayout.test.js
 * @brief Multilevel layout of a website page (plan 27o) in the site runtime: popups shown by the Show / hide action,
 *        placed next to their button, closed by their button, a click outside and Esc; panels that collapse; the
 *        height of the header for a stage that fills the window. The Layers section of the designer.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-website
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

const document = installFakeDom();
const { closePopup, enhanceOverlays, onAction, openStartPopup, toggleElement } = await import('../src/siteRuntime.js');

/** An element with attributes and children. */
function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  for (const child of children) node.append(child);
  return node;
}

/** A document of its own for the listeners of enhanceOverlays (a click outside, Esc). */
function pageDocument() {
  const listeners = {};
  return {
    listeners,
    documentElement: element('html'),
    createElement: (tag) => document.createElement(tag),
    querySelector: () => null,
    addEventListener: (type, handler) => { (listeners[type] ||= []).push(handler); },
    fire(type, event) { for (const handler of listeners[type] || []) handler(event); }
  };
}

/** A page: a stage with a panel, a popup at its button, a popup in the centre of the window, their links. */
function page() {
  const caption = element('h3', { 'data-h-node': 'c1', 'data-h-text': '' });
  caption.textContent = 'Results';
  const panel = element('section', { 'data-h-node': 'p1', 'data-h-control': 'group', 'data-h-overlay': 'panel',
    'data-h-collapse': 'closed' }, caption, element('div', { 'data-h-node': 't1', 'data-h-text': '' }));
  const auto = element('div', { 'data-h-node': 'a1', 'data-h-control': 'group', 'data-h-overlay': 'popup-auto' },
    element('div', { 'data-h-node': 't2', 'data-h-text': '' }));
  const kept = element('div', { 'data-h-node': 'k1', 'data-h-control': 'group', 'data-h-overlay': 'popup', 'data-h-anchor': 'center' });
  const other = element('div', { 'data-h-node': 'a2', 'data-h-control': 'group', 'data-h-overlay': 'popup-auto' });
  const stage = element('div', { 'data-h-node': 's1', 'data-h-control': 'group', 'data-h-layers': 'section' },
    element('div', { 'data-h-node': 'm1', 'data-h-instance': 'i1' }), panel, auto);
  const linkAuto = element('a', { 'data-h-action': 'toggle', 'data-h-target': 'a1' });
  const linkKept = element('a', { 'data-h-action': 'toggle', 'data-h-target': 'k1' });
  const linkOther = element('a', { 'data-h-action': 'toggle', 'data-h-target': 'a2' });
  const outside = element('p');
  const root = element('div', {}, stage, kept, other, linkAuto, linkKept, linkOther, outside);
  const doc = pageDocument();
  // the document finds the elements of the page (toggleElement of a close button, a click outside, Esc)
  doc.querySelector = (selector) => root.querySelector(selector);
  doc.querySelectorAll = (selector) => root.querySelectorAll(selector);
  root.ownerDocument = doc;
  return { root, doc, stage, panel, caption, auto, kept, other, linkAuto, linkKept, linkOther, outside };
}

test('popups (plan 27o): hidden at start, shown by the Show / hide action, the close button closes them', () => {
  const { root, auto, kept, linkKept } = page();
  enhanceOverlays(root, {});
  const close = kept.children.find((child) => child.classList.contains('h-site-overlay-close'));
  assert.ok(close, 'a close button');
  assert.equal(close.getAttribute('aria-label'), 'Close');
  assert.ok(auto.children.at(-1).classList.contains('h-site-overlay-close'), 'after the caption, not before it');
  enhanceOverlays(root, {});
  assert.equal(kept.children.filter((child) => child.classList.contains('h-site-overlay-close')).length, 1, 'one close button');
  // a popup is hidden by its kind: the first toggle shows it
  assert.equal(onAction({ target: linkKept, preventDefault() {} }, { document: root }), true);
  assert.ok(kept.classList.contains('h-site-shown'));
  assert.equal(linkKept.getAttribute('aria-expanded'), 'true');
  assert.ok(!kept.classList.contains('h-site-overlay-placed'), 'the centre of the window: not placed at the link');
  close.click();
  assert.ok(!kept.classList.contains('h-site-shown'));
  assert.equal(linkKept.getAttribute('aria-expanded'), 'false');
  closePopup(kept, root);
  assert.ok(!kept.classList.contains('h-site-shown'), 'closing a hidden popup changes nothing');
});

test('popup next to its button (plan 27o §3.2a): placed below the link, its place removed when hidden', () => {
  const { root, auto, linkAuto } = page();
  enhanceOverlays(root, {});
  assert.equal(toggleElement('a1', root, linkAuto), true);
  assert.ok(auto.classList.contains('h-site-overlay-placed'));
  assert.equal(auto.style.position, 'fixed');
  assert.equal(auto.style.top, '22px', 'below the link (fake box 0-20)');
  assert.equal(auto.style.left, '8px');
  assert.equal(toggleElement('a1', root, linkAuto), false);
  assert.ok(!auto.classList.contains('h-site-overlay-placed'));
  assert.equal(auto.style.position, undefined);
  // without the link (e.g. a close button): not placed
  toggleElement('a1', root);
  assert.ok(!auto.classList.contains('h-site-overlay-placed'));
  toggleElement('a1', root);
});

test('popup closed by a click outside (plan 27o): one at a time, its own link and its content do not close it, Esc', () => {
  const { root, doc, auto, other, kept, linkAuto, linkOther, outside } = page();
  enhanceOverlays(root, {});
  toggleElement('a1', root, linkAuto);
  toggleElement('k1', root);
  toggleElement('a2', root, linkOther);
  assert.ok(!auto.classList.contains('h-site-shown'), 'one popup-auto at a time');
  assert.ok(other.classList.contains('h-site-shown'));
  assert.ok(kept.classList.contains('h-site-shown'), 'a kept-open popup stays');
  doc.fire('pointerdown', { target: other });
  assert.ok(other.classList.contains('h-site-shown'), 'a click inside');
  doc.fire('pointerdown', { target: linkOther });
  assert.ok(other.classList.contains('h-site-shown'), 'its own link toggles it itself');
  doc.fire('pointerdown', { target: outside });
  assert.ok(!other.classList.contains('h-site-shown'), 'a click outside closes it');
  assert.ok(kept.classList.contains('h-site-shown'), 'not a popup that is kept open');
  toggleElement('a2', root, linkOther);
  doc.fire('keydown', { key: 'Enter' });
  assert.ok(other.classList.contains('h-site-shown'));
  doc.fire('keydown', { key: 'Escape' });
  assert.ok(!other.classList.contains('h-site-shown'), 'Esc closes it');
  assert.equal(document.activeElement, linkOther, 'the focus goes back to its link');
  closePopup(kept, root);
});

test('panel (plan 27o §3.3): collapsed at start, its caption expands and collapses it', () => {
  const { root, panel, caption } = page();
  enhanceOverlays(root, {});
  assert.ok(panel.classList.contains('h-site-collapsible'));
  assert.ok(panel.classList.contains('h-site-collapsed'), 'data-h-collapse="closed"');
  const button = caption.children.find((child) => child.classList.contains('h-site-overlay-collapse'));
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(button.title, 'Expand');
  caption.click();
  assert.ok(!panel.classList.contains('h-site-collapsed'));
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(button.title, 'Collapse');
  enhanceOverlays(root, {});
  assert.equal(caption.children.filter((child) => child.classList.contains('h-site-overlay-collapse')).length, 1, 'one button');
  // a panel without data-h-collapse, or without a caption: no button
  const plain = element('div', { 'data-h-overlay': 'panel' }, element('h3', { 'data-h-text': '' }));
  const bare = element('div', { 'data-h-overlay': 'panel', 'data-h-collapse': 'open' }, element('div', { 'data-h-text': '' }));
  const other = element('div', {}, plain, bare);
  other.ownerDocument = pageDocument();
  enhanceOverlays(other, {});
  assert.ok(!plain.classList.contains('h-site-collapsible'));
  assert.ok(!bare.classList.contains('h-site-collapsible'));
});

test('overlays in the preview of the designer (plan 27o): no buttons; the header height for a stage of the window', () => {
  const { root, kept, stage } = page();
  const doc = root.ownerDocument;
  const header = element('header');
  doc.querySelectorAll = () => [];
  header.getBoundingClientRect = () => ({ top: 0, bottom: 90, left: 0, right: 1200, width: 1200, height: 90 });
  doc.querySelector = (selector) => (selector === '.h-site-header' ? header : null);
  stage.setAttribute('data-h-layers', 'window');
  enhanceOverlays(root, { design: true });
  assert.equal(kept.children.length, 0, 'no close button in the designer');
  assert.equal(doc.documentElement.style['--h-site-header-size'], '90px');
  // a vertical header (a column on the left): none
  header.getBoundingClientRect = () => ({ top: 0, bottom: 800, left: 0, right: 240, width: 240, height: 800 });
  enhanceOverlays(root, { design: true });
  assert.equal(doc.documentElement.style['--h-site-header-size'], '0px');
});

test('a popup that opens by itself (plan 27o §10): once per browser and page, or always; never in the designer', () => {
  const popup = (open) => element('div', { 'data-h-node': 'h1', 'data-h-overlay': 'popup-auto', 'data-h-open': open });
  const open = (node, pageId, storage, runtime = { database: 'db' }) => {
    const root = element('div', {}, node);
    const doc = Object.assign(pageDocument(), { querySelector: () => node, querySelectorAll: () => [] });
    const opened = openStartPopup(root, { runtime, site: { pageId } }, { storage, doc });
    assert.equal(node.classList.contains('h-site-shown'), Boolean(opened));
    closePopup(node, doc);
    return Boolean(opened);
  };
  const kept = new Map();
  const storage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
  assert.equal(open(popup('first'), 1, storage, { database: 'db', design: true }), false, 'designer');
  assert.equal(open(popup('first'), 1, storage), true);
  assert.equal(open(popup('first'), 1, storage), false, 'the second visit');
  assert.equal(open(popup('first'), 2, storage), true, 'another page');
  assert.equal(open(popup('always'), 1, storage), true);
  assert.equal(open(popup('first'), 3, null), false, 'no storage');
  assert.equal(open(popup('first'), 3, { getItem: () => null, setItem() { throw new Error('full'); } }), false, 'not kept');
});
