/**
 * @file collectionView.test.js
 * @brief "Show collection" as a mode: check mark, return to the dataset; Column fields of the host (item 21, 2026-12-18).
 * @project     Heurist academic knowledge management system
 * @package     heurist-data
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from "node:test";
import assert from "node:assert/strict";
import { DataApplication } from "../../src/core/DataApplication.js";
import { HeuristDataHostAdapter } from "../../src/host/HeuristDataHostAdapter.js";

/** Application with a fake loader, engine and collection (the subscriber is told of every change, as HCollection). */
async function create({ collection = ["5", "6"], bridge = null } = {}) {
  const calls = { loads: [], shown: [], actions: [] };
  let ids = [...collection];
  let handler = null;
  const change = (next) => { ids = next; handler?.([...ids]); return Promise.resolve([...ids]); };
  const list = (value) => [value].flat().map(Number);
  const host = {
    initialize: async () => {}, getHostContext: () => ({ name: "heurist-explorer", runtimeMode: "main" }),
    supportsEditing: () => true, supportsCollection: () => true,
    getCollection: async () => [...ids],
    addToCollection: (value) => change([...new Set([...ids.map(Number), ...list(value)])]),
    removeFromCollection: (value) => change(ids.map(Number).filter((id) => !list(value).includes(id))),
    subscribeCollection: (value) => { handler = value; return () => { handler = null; }; },
    ...bridge,
  };
  const makeEngine = () => ({
    initialize: async () => {}, destroy: async () => {}, setData: async () => {}, setSelection: async () => {},
    setCollection: async () => {}, setCollectionShown: (value) => calls.shown.push(value),
    setDataSourceActions: async (value) => calls.actions.push(value),
  });
  const app = new DataApplication({
    container: {}, engine: makeEngine(), engineFactory: async () => makeEngine(), host,
    config: {
      engine: "recordlist", runtimeMode: "main", source: { selection: [] },
      engineOptions: { interaction: { persistentSelectionEnabled: true } },
    },
    loaders: {
      load: async (type, request) => {
        calls.loads.push([type, type === "source" ? request.querySourceId : request.query, request.fields]);
        const querySource = { fields: request.fields || [], source: { query: request.query }, toJSON: () => ({}) };
        return { querySource, response: { records: [], pagination: { total: 1 } } };
      },
    },
  });
  await app.initialize();
  calls.loads.length = 0;
  const source = (q, fields) => ({ reference: { type: "source", id: 7, key: "source:7" }, title: "People", request: { q }, presentation: { data: { fields } } });
  return { app, calls, source, change };
}

const COLLECTION = (ids) => ({ ids });

test("Show collection: a check mark; again: the dataset with its title and columns", async () => {
  const { app, calls, source } = await create();
  await app.setDataSource(source("t:10", ["1"]));
  await app.applyCollectionAction("show");
  assert.equal(calls.shown.at(-1), true);
  assert.deepEqual(calls.loads.at(-1)[1], COLLECTION(["5", "6"]));
  await app.applyCollectionAction("show");
  assert.equal(calls.shown.at(-1), false);
  assert.deepEqual(calls.loads.at(-1), ["query", "t:10", ["1"]]);
  assert.equal(app.dataSource.reference.id, 7);
  assert.equal(app.sourceTitle, "People");
  assert.deepEqual(app.currentResultsSource, { query: "t:10", fields: ["1"] });
  assert.equal(calls.loads.length, 3);
});

test("a Query Source loaded by its id comes back too", async () => {
  const { app, calls } = await create();
  await app.setQuerySource(9, { title: "Nine" });
  await app.applyCollectionAction("show");
  await app.applyCollectionAction("show");
  assert.deepEqual(calls.loads.at(-1).slice(0, 2), ["source", 9]);
  assert.equal(app.collectionView, null);
});

test("Clear collection, or its last record removed, while it is shown: the dataset, loaded once", async () => {
  for (const run of [
    (app) => app.applyCollectionAction("clear"),
    (app) => app.applyCollectionAction("remove", [5, 6]),
  ]) {
    const { app, calls, source } = await create();
    await app.setDataSource(source("t:10"));
    await app.applyCollectionAction("show");
    await run(app);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls.loads.length, 3);
    assert.equal(calls.loads.at(-1)[1], "t:10");
    assert.equal(app.collectionView, null);
  }
});

test("a changed collection is loaded again while shown, also when changed by another module", async () => {
  const { app, calls, source, change } = await create();
  await app.setDataSource(source("t:10"));
  await app.applyCollectionAction("show");
  await app.setRecordCollected(5, false);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls.loads.length, 3);
  assert.deepEqual(calls.loads.at(-1)[1], COLLECTION([6]));
  await change([6, 8]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls.loads.at(-1)[1], COLLECTION([6, 8]));
  await app.applyCollectionAction("show");
  assert.equal(calls.loads.at(-1)[1], "t:10", "still the dataset before the collection");
});

test("not shown: a changed or cleared collection loads nothing", async () => {
  const { app, calls, source } = await create();
  await app.setDataSource(source("t:10"));
  await app.applyCollectionAction("add", [8]);
  await app.applyCollectionAction("clear");
  assert.equal(calls.loads.length, 1);
  assert.deepEqual(calls.shown, []);
});

test("a new result ends the mode; a change of the view keeps it", async () => {
  const { app, calls, source } = await create();
  await app.setDataSource(source("t:10"));
  await app.applyCollectionAction("show");
  await app._replaceEngine();
  assert.equal(calls.shown.at(-1), true);
  assert.equal(calls.loads.length, 2);
  await app.setDataSource(source("t:12"));
  assert.equal(calls.shown.at(-1), false);
  assert.equal(app.collectionView, null);
});

test("Column fields: the button only with a dataset and a host that can edit them", async () => {
  let edits = 0;
  const { app, calls, source } = await create({
    bridge: { supportsSourceFieldsEditing: () => true, editSourceFields: async () => { edits += 1; return true; } },
  });
  assert.equal(calls.actions.at(-1).fieldsEditable, false);
  await app.setDataSource(source("t:10"));
  assert.equal(calls.actions.at(-1).fieldsEditable, true);
  assert.equal(await app.editSourceFields(), true);
  assert.equal(edits, 1);
  const other = await create();
  await other.app.setDataSource(source("t:10"));
  assert.equal(other.calls.actions.at(-1).fieldsEditable, false);
  assert.equal(await other.app.editSourceFields(), false);
});

test("host adapter: Column fields through the bridge", async () => {
  const host = (bridge) => new HeuristDataHostAdapter({ bridge });
  assert.equal(host({}).supportsSourceFieldsEditing(), false);
  assert.equal(host({ editSourceFields: () => true, canEditSourceFields: () => false }).supportsSourceFieldsEditing(), false);
  const adapter = host({ editSourceFields: async () => true, canEditSourceFields: () => true });
  assert.equal(adapter.supportsSourceFieldsEditing(), true);
  assert.equal(await adapter.editSourceFields(), true);
});
