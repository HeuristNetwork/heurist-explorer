/**
 * @file mapDocumentSelector.test.js
 * @brief The button *Zoom to map document extent* is not offered for the Workspace document of a map (2026-12-18).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './helpers/fakeDom.js';

installFakeDom();
const { MapDocumentSelector } = await import('../src/ui/documents/MapDocumentSelector.js');

const DOCUMENTS = [{ id: 'dynamic', title: 'Workspace', persistent: false }, { id: 12, title: 'Map', persistent: true }];

/** The titles of the buttons of every document row. */
function buttonTitles(options) {
  const container = document.createElement('div');
  new MapDocumentSelector({ api: {}, container, ...options }).render(DOCUMENTS, null);
  const titles = (element) => [...element.children].flatMap((child) => [
    ...(child.tagName?.toLowerCase() === 'button' ? [child.title] : []), ...titles(child)]);
  return [...container.children].map(titles);
}

test('the Workspace document of a map has no zoom button; a saved document and the timeline keep it', () => {
  const zoom = 'Zoom to map document extent';
  assert.deepEqual(buttonTitles({ dynamicExtent: false }), [[], [zoom]]);
  assert.deepEqual(buttonTitles({}), [[zoom], [zoom]]);
});

test('locked: the choice of the document is disabled (plan 44)', () => {
  const container = document.createElement('div');
  new MapDocumentSelector({ api: {}, container })
    .render([{ id: 1, title: 'One' }, { id: 2, title: 'Two' }], 1, null, { locked: true, onSwitchOff: () => {} });
  assert.deepEqual(container.querySelectorAll('input').map((input) => input.disabled), [true, true, true]);
});
