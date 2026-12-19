/**
 * @file pageSize.test.js
 * @brief The chosen page size is kept (the option is the initial one); the Table loads its columns when the view is changed.
 * @project     Heurist academic knowledge management system
 * @package     heurist-data
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from "node:test";
import assert from "node:assert/strict";
import { DataApplication } from "../../src/core/DataApplication.js";
import { normalizeDataConfigurationSettings } from "../../src/ui/config/dataConfigurationSchema.js";

/** Application with fake engines and a loader that records its requests. */
async function create(viewMode = "list") {
  const loads = [];
  const engines = [];
  const persistedSettings = normalizeDataConfigurationSettings({ config: { defaults: { pageSize: 100, viewMode } } });
  const makeEngine = () => {
    const engine = {
      data: [], initialize: async ({ options }) => { engine.options = structuredClone(options); }, destroy: async () => {},
      setData: async (value) => { engine.data.push(value); }, setSelection: async () => {},
      applyConfiguration: async (options) => { engine.options = structuredClone(options); },
    };
    engines.push(engine);
    return engine;
  };
  const app = new DataApplication({
    container: {}, engine: makeEngine(), engineFactory: async () => makeEngine(),
    host: { initialize: async () => {}, supportsCollection: () => false },
    config: {
      engine: persistedSettings.config.defaults.engine, persistedSettings,
      engineOptions: { pageLength: 100, interaction: {} }, source: { selection: [] },
    },
    loaders: {
      load: async (type, request) => {
        loads.push(request);
        return {
          querySource: { fields: request.fields || [], source: { query: request.query }, toJSON: () => ({}) },
          response: {
            records: [{ rec_ID: 1 }], meta: { withFields: request.includeQuerySourceFields },
            pagination: { total: 50, offset: request.offset || 0, limit: request.limit },
          },
        };
      },
    },
  });
  app.engineName = app.config.engine;
  await app.initialize();
  return { app, loads, engines };
}

test("the chosen page size is kept for new results and other views, until the option is changed", async () => {
  const { app, loads, engines } = await create();
  await app.setQuery("t:10", { fields: [{ field: "10:9" }] });
  assert.equal(loads.at(-1).limit, 100);
  await app._loadPage({ offset: 0, limit: 10 });
  await app.setQuery("t:12", { fields: [{ field: "10:9" }] });
  assert.equal(loads.at(-1).limit, 10);
  await app.requestViewMode("card");
  assert.equal(engines.at(-1).options.pageLength, 10);
  await app.requestViewMode("datatable");
  assert.equal(engines.at(-1).options.pageLength, 10);

  const settings = structuredClone(app.config.persistedSettings);
  assert.equal(settings.config.defaults.pageSize, 100, "the saved option does not change");
  settings.config.defaults.pageSize = 50;
  await app.applyConfiguration(settings);
  assert.equal(engines.at(-1).options.pageLength, 50);
});

test("from a list to the Table: the current page again, with the column fields", async () => {
  const { app, loads, engines } = await create();
  await app.setQuery("t:10", { fields: [{ field: "10:9" }] });
  await app._loadPage({ offset: 20, limit: 10 });
  assert.equal(loads.at(-1).includeQuerySourceFields, false);
  await app.requestViewMode("datatable");
  assert.equal(loads.length, 3);
  assert.deepEqual([loads.at(-1).includeQuerySourceFields, loads.at(-1).offset, loads.at(-1).limit], [true, 20, 10]);
  assert.equal(engines.at(-1).data.at(-1).meta.withFields, true);
  assert.equal(engines.at(-1).data.at(-1).pagination.offset, 20);
  await app.requestViewMode("list");
  assert.equal(loads.length, 3, "nothing to load for a list");
});

test("a page found by the search of the list: the Table starts from the whole result", async () => {
  const { app, loads } = await create();
  await app.setQuery("t:10", { fields: [{ field: "10:9" }] });
  await app._loadPage({ offset: 10, limit: 10, filter: { title: "a" } });
  await app.requestViewMode("datatable");
  assert.deepEqual([loads.at(-1).offset, loads.at(-1).filter], [0, undefined]);
});

test("without a result nothing is loaded; a failed load still shows the Table", async () => {
  const empty = await create();
  await empty.app.requestViewMode("datatable");
  assert.equal(empty.loads.length, 0);
  const { app, engines } = await create();
  await app.setQuery("t:10", { fields: [{ field: "10:9" }] });
  app.loaders.load = async () => { throw new Error("No connection"); };
  await app.requestViewMode("datatable");
  assert.equal(app.engineName, "datatables");
  assert.equal(engines.at(-1).data.length, 1);
});
