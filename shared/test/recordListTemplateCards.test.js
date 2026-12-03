/**
 * @file recordListTemplateCards.test.js
 * @brief HRecordList: report-template cards with "Take card size from template" and "Suppress record info" (2026-12-03).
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

test('Take card size from template: CSS for rows (width) and cards / extended (height)', () => {
  assert.match(css, /\.h-recordlist-fit-template > \.h-recordlist-row\.h-recordlist-template-item \{ flex:0 0 auto; width:max-content; max-width:100%; min-width:120px;/);
  assert.match(css, /\.h-recordlist-fit-template > \.h-recordlist-card\.h-recordlist-template-item \{ min-height:0;/);
  assert.match(css, /\.h-recordlist-fit-template > \.h-recordlist-big\.h-recordlist-template-item \{ min-height:120px; \}/);
});
