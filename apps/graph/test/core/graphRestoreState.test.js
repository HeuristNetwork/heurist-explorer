/**
 * @file graphRestoreState.test.js
 * @brief Tests reproduction of a published view: Query Source/query, expansions, visibility.
 * @project     Heurist academic knowledge management system
 * @package     heurist-graph
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from "node:test";
import assert from "node:assert/strict";
import { GraphApplication } from "../../src/core/GraphApplication.js";
import { GraphDocument } from "../../src/core/GraphDocument.js";

const doc = (ids, edges = []) =>
  new GraphDocument({
    records: ids.map((id) => ({ id, recordTypeId: id === 3 ? 48 : 10 })),
    edges,
  });

function makeApp(configOverrides, { querySourceQuery = "t:99" } = {}) {
  const loads = [];
  const engine = {
    initialize: async () => {},
    setGraph: async (g) => {
      engine.graph = g;
    },
    syncGraph: async (g) => {
      engine.graph = g;
    },
    mergeGraph: async (g) => {
      engine.graph = g;
    },
    setSelection: async () => {},
    fit: async () => {},
    destroy: async () => {},
  };
  const app = new GraphApplication({
    config: {
      selection: [],
      limits: { maxNodes: 5000, maxEdges: 10000, maxDepth: 5 },
      engineOptions: {},
      query: null,
      ...configOverrides,
    },
    engine,
    host: {},
    querySourceProvider: {
      load: async (id) => ({
        id,
        title: "Published Query Source",
        source: { query: querySourceQuery },
      }),
    },
    provider: {
      load: async (request) => {
        loads.push(request);
        if (request.rule) {
          const seeds = request.query.ids;
          return {
            graph: doc([...new Set([...seeds, 3])], [{ from: seeds[0], to: 3, fieldId: 7 }]),
            expansion: { targetIds: [3] },
          };
        }
        return { graph: doc([1, 2], [{ from: 1, to: 2, fieldId: 7 }]), total: 2 };
      },
    },
  });
  return { app, engine, loads };
}

test("a published querySourceId activates the Query Source instead of running a raw query", async () => {
  const { app, loads } = makeApp({ querySourceId: 5, query: "ids:1,2" });
  await app.initialize({ hidden: false });
  assert.equal(app.getState().querySourceId, 5);
  assert.equal(app.getState().query, "t:99", "loads the Query Source's own query");
  assert.ok(!loads.some((r) => r.query === "ids:1,2"), "the stale id query is not run");
});

test("with no querySourceId the persisted query is executed", async () => {
  const { app, loads } = makeApp({ querySourceId: null, query: "t:10" });
  await app.initialize({ hidden: false });
  assert.equal(app.getState().query, "t:10");
  assert.deepEqual(app.graph.recordIds, [1, 2]);
  assert.equal(loads[0].query, "t:10");
});

test("published base-scope expansions are re-enabled and driven to the saved depth", async () => {
  const rules = [{ query: { "lf:1": 1 }, levels: [] }];
  const { app, loads } = makeApp({
    query: "t:10",
    rules,
    initialExpansions: { rules, enabled: [true], depth: 1 },
  });
  await app.initialize({ hidden: false });
  assert.deepEqual(app.graph.recordIds, [1, 2, 3], "expansion added node 3");
  assert.ok(loads.some((r) => r.rule), "an expansion load ran during restore");
  const state = app.getState();
  assert.deepEqual(state.expansions.enabled, [true]);
  assert.equal(state.expansions.depth, 1);
});

test("published hidden record types are applied after the graph loads", async () => {
  const rules = [{ query: { "lf:1": 1 }, levels: [] }];
  const { app } = makeApp({
    query: "t:10",
    rules,
    initialExpansions: { rules, enabled: [true], depth: 1 },
    initialHidden: { recordTypes: [48], links: [], relationships: [] },
  });
  await app.initialize({ hidden: false });
  assert.deepEqual([...app.hiddenRecordTypes], [48]);
  assert.ok(
    !app.engine.graph.recordIds.includes(3),
    "the hidden record type is filtered out of the rendered graph",
  );
  assert.deepEqual(app.getState().hidden.recordTypes, [48]);
});

test("no persisted source leaves the graph in the empty state", async () => {
  const { app, loads } = makeApp({ querySourceId: null, query: null });
  const message = { hidden: true, textContent: "" };
  await app.initialize({ hidden: false }, { messageElement: message });
  assert.equal(loads.length, 0);
  assert.equal(message.hidden, false);
});

test("refresh: the same query and levels again, drawn as differences (plan 42)", async () => {
  const { app, engine, loads } = makeApp({});
  await app.initialize({ hidden: false });
  const calls = [];
  for (const name of ["setGraph", "syncGraph"]) {
    const draw = engine[name];
    engine[name] = async (graph) => { calls.push(name); return draw(graph); };
  }
  const rules = [{ name: "Places", query: { "lf:1": 1 }, levels: [] }];
  await app.setDataSource({ request: { q: "t:10", rules } });
  app.expansions.rules[0].enabled = true;
  await app.setExpansionDepth(1);
  assert.deepEqual(app.graph.recordIds, [1, 2, 3]);
  const enabled = app.expansions.rules.map((rule) => rule.enabled);
  const nodes = [...app.graph.recordIds];
  loads.length = 0;
  calls.length = 0;
  assert.deepEqual(await app.refreshRecords([77]), []);
  assert.equal(loads.length, 0, "not shown: no request");
  assert.deepEqual(await app.refreshRecords([1]), [1]);
  assert.equal(loads[0].query, "t:10");
  assert.ok(!calls.includes("setGraph"), "positions stay");
  assert.ok(calls.includes("syncGraph"));
  assert.equal(app.expansions.scope().depth, 1);
  assert.deepEqual(app.expansions.rules.map((rule) => rule.enabled), enabled);
  assert.deepEqual([...app.graph.recordIds], nodes);

  loads.length = 0;
  assert.deepEqual(await app.refreshRecords([1], { result: false }), [], "the result is loaded apart");
  app.pinned = true;
  await app.refreshResult();
  assert.equal(loads.length, 0, "a pinned graph ignores the result");
  await app.refreshRecords([1], { result: false });
  assert.ok(loads.length > 0, "but shows edited records");
});

test("refresh after a failed load runs the new query (plan 42)", async () => {
  const { app, loads } = makeApp({});
  await app.initialize({ hidden: false });
  await app.setDataSource({ request: { q: "t:10" } });
  const load = app.provider.load;
  app.provider.load = async () => { throw new Error("server"); };
  await assert.rejects(() => app.setDataSource({ request: { q: "t:12" } }));
  app.provider.load = load;
  loads.length = 0;
  await app.refresh();
  assert.equal(loads[0].query, "t:12");
  assert.equal(app.getState().query, "t:12");
});
