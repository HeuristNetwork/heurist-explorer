/**
 * @file recordListTemplateCards.test.js
 * @brief HRecordList: report-template cards with "Take card size from template" and "Suppress record info" (2026-12-03, size from the first item 2026-12-05).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installFakeDom } from './helpers/fakeDom.js';

installFakeDom();
const { HRecordList } = await import('../src/widgets/record-list/HRecordList.js');
const css = await readFile(new URL('../src/widgets/record-list/HRecordList.css', import.meta.url), 'utf8');

/** The shell of a template card with the given options (no widget is drawn). */
function shell(options) {
  const list = Object.create(HRecordList.prototype);
  list.options = { interaction: { persistentSelectionEnabled: false, adminInfoEnabled: true, editEnabled: false }, ...options };
  return list._templateShellHtml({ rec_ID: 5, rec_RecTypeID: 10, rec_Title: 'A' });
}

test('Suppress record info: no card top above the template', () => {
  assert.match(shell({}), /h-recordlist-card-top/);
  assert.doesNotMatch(shell({ hideRecordInfo: true }), /h-recordlist-card-top|h-recordlist-rectype-icon/);
  assert.match(shell({ hideRecordInfo: true }), /h-recordlist-template-content/);
});

test('Take card size from template: CSS uses the measured size (cards width + height, rows width)', () => {
  assert.match(css, /\.h-recordlist-fit-template\[data-view-mode="card"\] \{ grid-template-columns:repeat\(auto-fill,minmax\(min\(var\(--h-recordlist-fit-width,190px\),100%\),1fr\)\); \}/);
  assert.match(css, /\.h-recordlist-fit-template > \.h-recordlist-card\.h-recordlist-template-item \{ min-height:var\(--h-recordlist-fit-height,120px\); \}/);
  assert.match(css, /\.h-recordlist-fit-template > \.h-recordlist-row\.h-recordlist-template-item \{ flex:0 0 var\(--h-recordlist-fit-width,280px\);/);
  assert.match(css, /\.h-recordlist-fit-template > \.h-recordlist-big\.h-recordlist-template-item,/);
  assert.doesNotMatch(css, /align-self:start/);
});

/** A list with a stub content and item for measuring. */
function fitList(viewMode, fitTemplate = true) {
  const list = Object.create(HRecordList.prototype);
  list.options = { viewMode, fitTemplate, cardTemplate: 'recordCardRow.tpl' };
  const props = new Map();
  list.content = {
    clientWidth: 500,
    style: { setProperty: (name, value) => props.set(name, value), removeProperty: (name) => props.delete(name) },
  };
  const item = { style: {}, getBoundingClientRect: () => ({ width: 130.4, height: 171.2 }) };
  return { list, props, item };
}

test('Take card size from template: the first item gives the size, measured once', () => {
  const card = fitList('card');
  card.list._fitFirstItem(card.item);
  assert.equal(card.props.get('--h-recordlist-fit-width'), '131px');
  assert.equal(card.props.get('--h-recordlist-fit-height'), '172px');
  assert.equal(card.item.style.width, '');
  assert.equal(card.item.style.flex, '');
  card.item.getBoundingClientRect = () => ({ width: 300, height: 300 });
  card.list._fitFirstItem(card.item);
  assert.equal(card.props.get('--h-recordlist-fit-width'), '131px');

  // a row is measured without its flex-basis (it wins over the width)
  const row = fitList('row');
  let flexAtMeasure = null;
  row.item.getBoundingClientRect = () => {
    flexAtMeasure = row.item.style.flex;
    return { width: 130.4, height: 171.2 };
  };
  row.list._fitFirstItem(row.item);
  assert.equal(flexAtMeasure, '0 0 auto');
  assert.equal(row.props.get('--h-recordlist-fit-width'), '131px');
  assert.equal(row.props.has('--h-recordlist-fit-height'), false);

  const big = fitList('big');
  big.list._fitFirstItem(big.item);
  assert.equal(big.props.size, 0);

  const off = fitList('card', false);
  off.list._fitFirstItem(off.item);
  assert.equal(off.props.size, 0);
});

test('Take card size from template: the width is at most the pane', () => {
  const row = fitList('row');
  row.item.getBoundingClientRect = () => ({ width: 900, height: 100 });
  row.list._fitFirstItem(row.item);
  assert.equal(row.props.get('--h-recordlist-fit-width'), '500px');
});
