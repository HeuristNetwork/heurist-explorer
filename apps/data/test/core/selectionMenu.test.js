/**
 * @file selectionMenu.test.js
 * @brief Tests the "Selected" menu: Show selected toggle, Select none, empty collection.
 * @project     Heurist academic knowledge management system
 * @package     heurist-data
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DataApplication } from "../../src/core/DataApplication.js";

const list = await readFile(new URL("../../../../shared/src/widgets/record-list/HRecordList.js", import.meta.url), "utf8");
const html = await readFile(new URL("../../../../shared/src/widgets/record-list/HRecordList.html", import.meta.url), "utf8");
const table = await readFile(new URL("../../src/engine/datatables/DataTablesAdapter.js", import.meta.url), "utf8");
const css = await readFile(new URL("../../../../shared/src/widgets/record-list/HRecordList.css", import.meta.url), "utf8");

test("Show selected has a check mark while on; Select none switches it off; nothing to show without a selection", () => {
  assert.match(html, /data-selection-action="show"><span data-label="Show selected"><\/span><i class="fa-solid fa-check h-recordlist-menu-check"/);
  assert.match(list, /show\.classList\.toggle\("is-checked", this\.showSelectionOnly === true\)/);
  assert.match(list, /this\.selected\.clear\(\);\s*this\.showSelectionOnly = false;/);
  assert.match(list, /if \(!this\.showSelectionOnly && !this\.selected\.size\) return;/);
});

test("Show collection shows the collection size and does nothing for an empty collection", () => {
  assert.match(html, /data-role="collection-count"/);
  assert.match(list, /else if \(action === "show" && \(this\.collected\.size \|\| this\.collectionShown\)\)/);
  assert.match(table, /else if \(name === "show" && \(this\.collected\.size \|\| this\.collectionShown\)\)/);
  assert.match(table, /this\.collectionCount\.textContent = `\(\$\{this\.collected\?\.size \|\| 0\}\)`/);
});

test("records are not text-selected by Shift+click", () => {
  assert.match(css, /\.h-recordlist-content \{ user-select:none;/);
});

test("showing an empty collection keeps the current result", async () => {
  const app = Object.create(DataApplication.prototype);
  app.config = { engineOptions: { interaction: { persistentSelectionEnabled: true } } };
  app.host = { supportsCollection: () => true };
  app.collection = [];
  app.clearData = () => assert.fail("the current result must stay");
  app.setQuery = () => assert.fail("nothing to show");
  assert.equal(await app.applyCollectionAction("show"), false);
});

test("collectionMode: a permanent checkbox or a +/- row action (default mouseover); collected records highlighted", () => {
  assert.match(list, /collectionMode: options\.collectionMode === "permanent" \? "permanent" : "mouseover"/);
  assert.match(list, /if \(this\.options\.collectionMode !== "permanent"\) return "";/);
  assert.match(list, /data-record-action="collect"/);
  assert.match(list, /item\.classList\.toggle\("h-recordlist-collected"/);
  assert.match(css, /\.h-recordlist-item\.h-recordlist-collected \{ background: var\(--h-color-attention\); \}/);
  assert.match(css, /\.h-recordlist-item\.h-recordlist-selected\.h-recordlist-collected \{ background: var\(--h-color-attention-selected\); \}/);
});

test("Table view: the same collectionMode and collected-row colours", () => {
  assert.match(table, /const collectionColumn = collectionEnabled && this\.options\.collectionMode === "permanent";/);
  assert.match(table, /data-action="collect"/);
  assert.match(table, /node\.classList\.toggle\("heurist-data-collected", inCollection\)/);
});

test("Table view: rows get their collected state when drawn (first draw runs before this.instance is set)", () => {
  assert.match(table, /rowCallback: \(row, data\) => \{/);
  assert.match(table, /this\._syncRowCollection\(row, id\);/);
});

test("list and Table view share the admin info markup (regular eye and bookmark icons)", () => {
  assert.match(list, /adminInfoHtml\(record, "h-recordlist"\)/);
  assert.match(table, /adminInfoHtml\(\s*record,\s*"heurist-data"/);
});

test("Save selection / collection as Query Source: menu items only with selectionSaveEnabled (not in the record manager)", () => {
  assert.match(html, /<li data-selection-save><button class="h-menu-item" data-save-selection="selection">/);
  assert.match(html, /<li data-collection-action data-selection-save><button class="h-menu-item" data-save-selection="collection">/);
  assert.match(list, /el\.hidden = this\.options\.selectionSaveEnabled !== true/);
  assert.match(list, /this\.onSaveSelection\?\.\(kind, ids\)/);
  assert.match(table, /const saveEnabled = this\.options\.selectionSaveEnabled === true;/);
  assert.match(table, /this\.onSaveSelection\?\.\(kind, ids\)/);
});

test("requestSaveSelection: the selection or the collection goes to the host with a name; nothing to save: false", async () => {
  const { HeuristDataHostAdapter } = await import("../../src/host/HeuristDataHostAdapter.js");
  const calls = [];
  const host = new HeuristDataHostAdapter({ bridge: { saveSelectionAsSource: async (ids, options) => { calls.push([ids, options]); return { saved: true, recordId: 9 }; } } });
  assert.equal(host.supportsSaveSelection(), true);
  assert.equal(new HeuristDataHostAdapter({ bridge: {} }).supportsSaveSelection(), false);
  const app = Object.create(DataApplication.prototype);
  app.host = host;
  app.selection = [3, 4];
  app.collection = [7];
  assert.deepEqual(await app.requestSaveSelection("selection"), { saved: true, recordId: 9 });
  assert.deepEqual(calls[0], [[3, 4], { title: "Selected records (2)" }]);
  await app.requestSaveSelection("collection");
  assert.deepEqual(calls[1], [[7], { title: "My collection (1)" }]);
  await app.requestSaveSelection("selection", [5]);
  assert.deepEqual(calls[2][0], [5], "the records given by the engine");
  app.selection = [];
  assert.equal(await app.requestSaveSelection("selection"), false);
  app.host = new HeuristDataHostAdapter({ bridge: {} });
  app.selection = [3];
  assert.equal(await app.requestSaveSelection("selection"), false);
});

test("engine option selectionSaveEnabled: a host that can edit and has the Quick editor", () => {
  const app = Object.create(DataApplication.prototype);
  app.config = { engineOptions: {} };
  app.host = { supportsEditing: () => true, supportsSaveSelection: () => true };
  assert.equal(app._engineOptions().selectionSaveEnabled, true);
  app.host = { supportsEditing: () => false, supportsSaveSelection: () => true };
  assert.equal(app._engineOptions().selectionSaveEnabled, false);
  app.host = { supportsEditing: () => true };
  assert.equal(app._engineOptions().selectionSaveEnabled, false);
});
