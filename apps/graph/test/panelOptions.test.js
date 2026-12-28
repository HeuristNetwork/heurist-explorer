/**
 * @file panelOptions.test.js
 * @brief Control panel options of the graph (2026-12-18): layouts, expansion controls, nodes and edges, no panel.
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
import { installFakeDom } from "../../../shared/test/helpers/fakeDom.js";
import { describeConfigurationForm } from "../../../shared/src/data/moduleConfigurationForm.js";
import { GraphApplication } from "../src/core/GraphApplication.js";
import { GraphDocument } from "../src/core/GraphDocument.js";
import { GRAPH_LAYOUTS, graphUiOptions, normalizeLayouts, startLayout } from "../src/core/graphLayouts.js";
import { graphConfiguration } from "../src/configuration.js";
import { createHeuristGraphConfig } from "../src/graphConfig.js";
import { NetworkMovement } from "../src/engine/visnetwork/NetworkLayout.js";

const settingsOf = (ui = {}, defaults = {}) => graphConfiguration.normalize({ options: { ui }, config: { defaults } });

function makeApp(config, { failAt = 0 } = {}) {
  const applied = [];
  const engine = {
    initialize: async () => {}, setSelection: async () => {}, destroy: async () => {},
    setGraph: async () => {}, syncGraph: async () => {}, mergeGraph: async () => {},
    applyConfiguration: async (options, behaviour) => { applied.push([options.layoutMode, behaviour]); },
  };
  const app = new GraphApplication({
    config: { ...config, loadPreferencesOnInit: false },
    engine,
    host: {},
    provider: {
      load: async (request) => {
        if (!request.rule) return { graph: new GraphDocument({ records: [{ id: 1, recordTypeId: 10 }], edges: [] }), total: 1 };
        const from = request.query.ids[0];
        if (failAt && from >= failAt) throw new Error("too many");
        return { graph: new GraphDocument({ records: [{ id: from, recordTypeId: 10 }, { id: from + 1, recordTypeId: 10 }],
          edges: [{ from, to: from + 1, fieldId: 7 }] }), expansion: { targetIds: [from + 1] } };
      },
    },
  });
  return { app, applied };
}

const rules = [{ query: { "lf:1": 1 }, levels: [{ query: { "lf:2": 1 }, levels: [{ query: { "lf:3": 1 } }] }] }];
const pageConfig = (ui, state, defaults) => createHeuristGraphConfig({
  runtime: { runtimeMode: "published" }, settings: settingsOf(ui, defaults), state });

test("layouts: the form has the same terms; one stored name becomes a list; default ForceAtlas2", () => {
  const field = describeConfigurationForm(graphConfiguration.form, { mode: "website" })
    .find((row) => row.key === "config.defaults.layoutMode");
  assert.deepEqual(field.terms, GRAPH_LAYOUTS.map(({ id, label }) => ({ id, label })));
  assert.deepEqual(settingsOf().config.defaults.layoutMode, ["forceAtlas2"]);
  assert.deepEqual(settingsOf({}, { layoutMode: "grid" }).config.defaults.layoutMode, ["grid"]);
  assert.deepEqual(normalizeLayouts(["grid", "x", "automatic"]), ["automatic", "grid"]);
  assert.deepEqual(normalizeLayouts([]), ["forceAtlas2"]);
});

test("start layout: a selected one; without the panel the published one", () => {
  const defaults = { layoutMode: ["automatic", "grid"] };
  assert.equal(startLayout(settingsOf({}, defaults)), "automatic");
  assert.equal(startLayout(settingsOf({}, defaults), "grid"), "grid");
  assert.equal(startLayout(settingsOf({}, defaults), "record-types"), "automatic");
  assert.equal(startLayout(settingsOf({ enabled: false }, defaults), "record-types"), "record-types");
});

test("form: the panel is on and disabled in configuration mode, its sections are options of pages", () => {
  const rows = (mode) => Object.fromEntries(describeConfigurationForm(graphConfiguration.form, { mode }).map((row) => [row.key, row]));
  const configuration = rows("configuration");
  assert.deepEqual(configuration["options.ui.enabled"].forced, { value: true });
  assert.equal(configuration["options.ui.enabled"].shown, true);
  assert.equal(configuration["options.ui.showExpand"].shown, false);
  assert.equal(configuration["options.ui.showNodesEdges"].shown, false);
  assert.equal(configuration["config.defaults.layoutMode"].shown, true);
  for (const mode of ["website", "publication"]) {
    for (const key of ["options.ui.enabled", "options.ui.showExpand", "options.ui.showNodesEdges", "config.defaults.layoutMode"]) {
      assert.equal(rows(mode)[key].shown, true, `${mode} ${key}`);
      assert.equal(rows(mode)[key].forced, null, `${mode} ${key}`);
    }
  }
  const off = { enabled: false, showExpand: false, showNodesEdges: false };
  assert.deepEqual(graphUiOptions(off, "main"), { enabled: true, showExpand: true, showNodesEdges: true });
  assert.equal(graphUiOptions(off, "published"), off);
});

test("publication without state: the source and rules stay; the layout without the panel", () => {
  const state = { query: "t:10", layout: "grid", selection: [1], hidden: { recordTypes: [10] },
    expansions: { rules, enabled: [false], depth: 0 } };
  const prepare = (ui) => graphConfiguration.preparePublication({ settings: settingsOf(ui), state, publish: { preserveState: false } }).state;
  assert.deepEqual(prepare({}), { query: "t:10", querySourceId: null, querySourceTitle: null, expansions: { rules } });
  assert.deepEqual(prepare({ enabled: false }),
    { query: "t:10", querySourceId: null, querySourceTitle: null, layout: "grid", expansions: { rules } });
});

test("no panel: every rule to the deepest level, also for records that come later", async () => {
  const { app } = makeApp(pageConfig({ enabled: false }, { query: "t:10", layout: "grid", expansions: { rules } }));
  await app.initialize({ hidden: false });
  assert.deepEqual(app.graph.recordIds, [1, 2, 3, 4]);
  assert.equal(app.getState().layout, "grid");
  await app.setDataSource({ request: { q: "t:11", rules: [rules[0].levels[0]] } });
  assert.deepEqual(app.graph.recordIds, [1, 2, 3]);
});

test("no panel: a saved state is kept; with the panel and without Expand to the deepest level nothing is expanded by itself", async () => {
  const saved = makeApp(pageConfig({ enabled: false }, { query: "t:10", expansions: { rules, enabled: [true], depth: 1 } })).app;
  await saved.initialize({ hidden: false });
  assert.deepEqual(saved.graph.recordIds, [1, 2]);
  const panel = makeApp(pageConfig({}, { query: "t:10", expansions: { rules } }, { expandWhole: false })).app;
  await panel.initialize({ hidden: false });
  assert.deepEqual(panel.graph.recordIds, [1]);
});

test("no panel: a level that fails leaves the levels above it", async () => {
  const { app } = makeApp(pageConfig({ enabled: false }, { query: "t:10", expansions: { rules } }), { failAt: 3 });
  const warnings = [];
  app.addEventListener("heurist-graph-warning", (event) => warnings.push(event.detail.message));
  await app.initialize({ hidden: false });
  assert.deepEqual(app.graph.recordIds, [1, 2, 3]);
  assert.deepEqual(warnings, ["too many"]);
});

test("a rearrangement before the layout has settled keeps the fit of the first one", () => {
  const network = { on: () => {}, off: () => {}, setOptions: () => {}, stabilize: () => {}, startSimulation: () => {} };
  const movement = new NetworkMovement(network);
  let fits = 0;
  movement.arrange({ movement: "once" }, () => { fits += 1; });
  movement.arrange({ movement: "once" });
  movement.freeze();
  movement.arrange({ movement: "once" });
  movement.freeze();
  assert.equal(fits, 1);
});

test("control panel: sections by options, layout selector for more than one layout", async () => {
  installFakeDom();
  const { GraphControlPanel } = await import("../src/ui/GraphControlPanel.js");
  const { HeuristGraphPublicApi } = await import("../src/host/HeuristGraphPublicApi.js");
  const build = async (ui, defaults) => {
    const config = pageConfig(ui, { query: "t:10" }, defaults);
    const { app, applied } = makeApp(config);
    await app.initialize({ hidden: false });
    const parent = document.createElement("div");
    const container = document.createElement("div");
    parent.append(container);
    const panel = new GraphControlPanel({ api: new HeuristGraphPublicApi(app), container, options: { ...config.ui, runtimeMode: "published" } });
    await panel.mount();
    return { panel, app, applied };
  };
  const one = (await build({ showNodesEdges: false, showExpand: false }, {})).panel;
  assert.equal(one.legendSection.hidden, true);
  assert.equal(one.rulesFooter.hidden, true);
  assert.equal(one.layoutSection.hidden, true);
  const { panel, app, applied } = await build({}, { layoutMode: ["forceAtlas2", "grid"] });
  assert.equal(Boolean(panel.legendSection.hidden), false);
  assert.equal(Boolean(panel.rulesFooter.hidden), false);
  assert.equal(panel.layoutSection.hidden, false);
  assert.equal(panel.layoutSelector.value, "forceAtlas2");
  await app.setLayout("grid");
  assert.equal(panel.layoutSelector.value, "grid");
  assert.deepEqual(applied, [["grid", { fit: true }]]);
});

test("website page with the panel: Expand to the deepest level for every page search, unless switched off (2026-12-24)", async () => {
  // website pages run with runtimeMode "published" (PageRenderer)
  const website = (defaults) => createHeuristGraphConfig({ runtime: { runtimeMode: "published" }, settings: settingsOf({}, defaults) });
  const { app } = makeApp(website());
  await app.initialize({ hidden: false });
  await app.setDataSource({ request: { q: "t:10", rules } });
  assert.deepEqual(app.graph.recordIds, [1, 2, 3, 4]);
  const off = makeApp(website({ expandWhole: false })).app;
  await off.initialize({ hidden: false });
  await off.setDataSource({ request: { q: "t:10", rules } });
  assert.deepEqual(off.graph.recordIds, [1]);
  const field = describeConfigurationForm(graphConfiguration.form, { mode: "website" })
    .find((row) => row.key === "config.defaults.expandWhole");
  assert.equal(field.shown, true);
  const main = makeApp(createHeuristGraphConfig({ runtime: { runtimeMode: "main" }, settings: settingsOf() })).app;
  await main.initialize({ hidden: false });
  await main.setDataSource({ request: { q: "t:10", rules } });
  assert.deepEqual(main.graph.recordIds, [1]);
  assert.equal(describeConfigurationForm(graphConfiguration.form, { mode: "configuration" })
    .find((row) => row.key === "config.defaults.expandWhole")?.shown ?? false, false);
});
