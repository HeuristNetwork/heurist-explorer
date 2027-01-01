/**
 * @file cmsLayers.test.js
 * @brief Multilevel layout of a website page (plan 27o): stage and overlay attributes in the edit model, Map with panels,
 *        popups in the named elements; the placement of an element next to its button (placement.js).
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
import { CmsRecordDocument } from '../src/site/cmsEdit.js';
import { cmsAnchorsOf, cmsOverlayAnchor, isCmsPopup } from '../src/site/cmsLayers.js';
import { placeNear } from '../src/widgets/popover/placement.js';

const CONFIG = JSON.stringify({ schema: 'heurist-cms/4' });

/** A new document with Map with panels: the stage, its map and its panel. */
function stageDocument() {
  const doc = new CmsRecordDocument({ parts: { content: '' }, config: CONFIG });
  const stage = doc.insertElement('content', 'mapPanels');
  const [map, panel] = doc.tree('content')[0].children;
  return { doc, stage, map: map.id, panel: panel.id };
}

test('cmsLayers (plan 27o): anchors of a kind, the default first; a stored anchor not allowed is the default', () => {
  assert.equal(cmsAnchorsOf('popup')[0], 'button');
  assert.equal(cmsAnchorsOf('panel')[0], 'top-right');
  assert.equal(cmsAnchorsOf('panel').includes('button'), false, 'a panel is not placed at a button');
  assert.equal(cmsAnchorsOf('panel').length, 9);
  assert.equal(cmsOverlayAnchor('panel', 'button'), 'top-right');
  assert.equal(cmsOverlayAnchor('popup-auto', null), 'button');
  assert.equal(cmsOverlayAnchor('popup', 'bottom'), 'bottom');
  assert.equal(isCmsPopup('popup-auto'), true);
  assert.equal(isCmsPopup('panel'), false);
});

test('Map with panels (plan 27o): a stage filling the window, a map as its base, a panel with a caption', () => {
  const { doc, stage, map, panel } = stageDocument();
  const html = doc.html('content');
  assert.match(html, /data-h-layers="window"/);
  assert.equal(doc.layers(stage), 'window');
  assert.equal(doc.instance(doc.find(map).node.attrs.find(([name]) => name === 'data-h-instance')[1]).type, 'map');
  assert.deepEqual(doc.overlay(panel), { kind: 'panel', anchor: 'top-right', collapse: 'open', open: '' });
  assert.equal(doc.caption(panel).text, 'Panel');
  assert.match(html, /<section [^>]*data-h-overlay="panel"[^>]*aria-labelledby=/, 'a section labelled by its caption');
  assert.deepEqual(doc.nodeStyle(panel), { width: '20em' });
  assert.equal(doc.inStage(panel), true);
  assert.equal(doc.inStage(stage), false);
  const item = doc.tree('content')[0];
  assert.equal(item.layers, 'window');
  assert.equal(item.children[1].overlay, 'panel');
});

test('overlay settings (plan 27o): defaults not stored, a panel only in a stage, a popup hidden by its kind', () => {
  const { doc, stage, panel } = stageDocument();
  assert.equal(doc.setOverlay(panel, { kind: 'panel', anchor: 'bottom-left', collapse: 'closed' }), true);
  assert.match(doc.html('content'), /data-h-anchor="bottom-left"/);
  assert.match(doc.html('content'), /data-h-collapse="closed"/);
  assert.equal(doc.setOverlay(panel, { kind: 'panel', anchor: 'bottom-left', collapse: 'closed' }), false, 'no change');
  assert.equal(doc.setOverlay(panel, { kind: 'panel', anchor: 'top-right', collapse: '' }), true);
  assert.doesNotMatch(doc.html('content'), /data-h-anchor|data-h-collapse/, 'the default anchor and no collapse: not stored');
  // a popup: at its button by default, no collapse; data-h-hidden is not needed
  doc.setHidden(panel, true);
  assert.equal(doc.setOverlay(panel, { kind: 'popup-auto', collapse: 'open' }), true);
  assert.deepEqual(doc.overlay(panel), { kind: 'popup-auto', anchor: 'button', collapse: '', open: '' });
  // opens by itself (§10): only popups, known values only
  assert.equal(doc.setOverlay(panel, { kind: 'popup-auto', open: 'first' }), true);
  assert.match(doc.html('content'), /data-h-open="first"/);
  assert.equal(doc.overlay(panel).open, 'first');
  doc.setOverlay(panel, { kind: 'popup-auto', open: 'never' });
  assert.doesNotMatch(doc.html('content'), /data-h-open/);
  assert.equal(doc.hidden(panel), false);
  assert.equal(doc.setOverlay(panel, { kind: 'popup', anchor: 'center' }), true);
  assert.equal(doc.overlay(panel).anchor, 'center');
  // a normal group again: no overlay attributes
  assert.equal(doc.setOverlay(panel, { kind: '' }), true);
  assert.doesNotMatch(doc.html('content'), /data-h-overlay|data-h-anchor/);
  // a panel outside a stage: refused; a popup anywhere
  const group = doc.insertElement('content', 'group');
  assert.equal(doc.setOverlay(group, { kind: 'panel' }), false);
  assert.equal(doc.setOverlay(group, { kind: 'popup' }), true);
  assert.equal(doc.overlay(group).anchor, 'button');
  // a stage made a normal group: its panels become groups, its popups stay
  doc.setOverlay(panel, { kind: 'panel' });
  const popup = doc.insertElement('content', 'group', { id: stage, position: 'inside' });
  doc.setOverlay(popup, { kind: 'popup' });
  assert.equal(doc.setLayers(stage, ''), true);
  assert.equal(doc.overlay(panel).kind, '');
  assert.equal(doc.overlay(popup).kind, 'popup');
  assert.equal(doc.layers(stage), '');
  assert.equal(doc.setLayers(stage, 'section'), true);
  assert.equal(doc.setLayers(stage, 'grid'), true, 'an unknown layout removes it');
  assert.equal(doc.layers(stage), '');
});

test('stage and overlays only on groups (plan 27o): not on a text, a module or a panel of tabs', () => {
  const { doc, map } = stageDocument();
  const text = doc.insertElement('content', 'text');
  const tabs = doc.insertElement('content', 'tabs');
  const tab = doc.panels(tabs)[0];
  for (const id of [text, map, tab]) {
    assert.equal(doc.setLayers(id, 'section'), false);
    assert.equal(doc.setOverlay(id, { kind: 'popup' }), false);
    assert.equal(doc.layers(id), '');
    assert.equal(doc.overlay(id).kind, '');
  }
});

test('named elements (plan 27o): popups are marked for the Show / hide action', () => {
  const { doc, panel } = stageDocument();
  const group = doc.insertElement('content', 'group');
  doc.setName(group, 'info');
  doc.setOverlay(group, { kind: 'popup-auto' });
  doc.setName(panel, 'results');
  const names = doc.names();
  assert.equal(names.find((entry) => entry.name === 'info').popup, true);
  assert.equal(names.find((entry) => entry.name === 'results').popup, false);
});

/** An element of the given size with a style object. */
function box({ width = 200, height = 100 } = {}) {
  return { offsetWidth: width, offsetHeight: height, scrollHeight: height, style: {} };
}

/** An anchor at a place of the window. */
function anchor(top, left = 50, height = 20, width = 80) {
  return { getBoundingClientRect: () => ({ top, bottom: top + height, left, right: left + width, width, height }) };
}

test('placeNear (plan 27o §3.2a): below the anchor, above when there is no room below, inside the window', () => {
  const win = { innerWidth: 1000, innerHeight: 600 };
  const below = box();
  assert.equal(placeNear(below, anchor(100), { win }), true);
  assert.deepEqual([below.style.position, below.style.top, below.style.left], ['fixed', '122px', '50px']);
  assert.equal(below.style.maxHeight, '464px');
  // near the bottom of the window: above the anchor
  const above = box({ height: 200 });
  placeNear(above, anchor(500), { win });
  assert.equal(above.style.top, '298px');
  assert.equal(above.style.maxHeight, '484px');
  // not flipped (the popovers of Explorer): below, the smallest max-height
  const kept = box({ height: 200 });
  placeNear(kept, anchor(500), { win, flip: false });
  assert.equal(kept.style.top, '522px');
  assert.equal(kept.style.maxHeight, '160px');
  // at the right edge: moved left; aligned to the right edge of the anchor
  const right = box({ width: 300 });
  placeNear(right, anchor(100, 900), { win });
  assert.equal(right.style.left, '692px');
  const aligned = box({ width: 300 });
  placeNear(aligned, anchor(100, 400), { win, align: 'right' });
  assert.equal(aligned.style.left, '180px');
  assert.equal(placeNear(box(), {}, { win }), false, 'no box');
});
