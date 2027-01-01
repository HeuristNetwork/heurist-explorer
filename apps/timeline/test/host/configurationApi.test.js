/**
 * @file configurationApi.test.js
 * @brief The configuration API of heurist-timeline without a running module (plan 29 §12).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { applyTimelineSettings, createHeuristTimelineConfig } from "../../src/timelineConfig.js";
import { HeuristTimelinePublicApi } from "../../src/host/HeuristTimelinePublicApi.js";
import { HeuristTimelineConfigurationApi } from "../../src/host/HeuristTimelineConfigurationApi.js";

const api = new HeuristTimelineConfigurationApi({});

test("the defaults are valid settings", () => {
  const defaults = api.getConfigurationDefaults();
  assert.ok(defaults.format.startsWith("heurist-"));
  assert.deepEqual(api.validateConfiguration(defaults), []);
});

test("an unknown key is reported", () => {
  const errors = api.validateConfiguration({ options: { ui: { noSuchOption: true } } });
  assert.deepEqual(errors.map((error) => error.key), ["options.ui.noSuchOption"]);
});

test("describeConfiguration: every option of the form, publication forces no editing", () => {
  const description = api.describeConfiguration({ mode: "publication" });
  assert.equal(description.mode, "publication");
  assert.ok(description.options.length > 3);
  const help = description.options.find((row) => row.key === "options.ui.showHelp");
  assert.deepEqual(help?.forced, { value: false });
  assert.ok(description.options.every((row) => row.key.startsWith("options.") || row.key.startsWith("config.")
    || row.key.startsWith("publish.")));
});

test("Map documents: only in the form of a website page (2027-01-01)", () => {
  const shown = (mode) => api.describeConfiguration({ mode }).options
    .filter((row) => row.key.startsWith("options.mapDocuments.") && row.shown).length;
  assert.equal(shown("configuration"), 0);
  assert.equal(shown("publication"), 0);
  assert.ok(shown("website") > 0);
});

test("the options of the form are stored as the user's preferences and read at the start (2027-01-01)", async () => {
  const saved = [];
  const warnings = [];
  const config = createHeuristTimelineConfig({ runtime: {}, settings: {} });
  assert.equal(config.loadPreferencesOnInit, true);
  const host = {
    bridge: { openConfiguration: async ({ value }) => ({ ...value, options: { ...value.options, ui: { ...value.options.ui, showCurrentDocument: false } } }) },
    savePreferences: async (value) => saved.push(value)
  };
  const timeline = new HeuristTimelinePublicApi({ config, host, engine: { setOptions() {} },
    dispatch: (name, detail) => { if (name === "heurist-timeline-warning") warnings.push(detail); } });
  await timeline.openPreferencesDialog();
  assert.equal(config.ui.showCurrentDocument, false);
  assert.equal(saved[0].options.ui.showCurrentDocument, false);

  const next = applyTimelineSettings(createHeuristTimelineConfig({ runtime: {}, settings: {} }), saved[0]);
  assert.equal(next.ui.showCurrentDocument, false);
  // a page has its own settings
  assert.equal(createHeuristTimelineConfig({ runtime: { runtimeMode: "published" }, settings: {} }).loadPreferencesOnInit, false);
  assert.equal(createHeuristTimelineConfig({ runtime: {}, settings: saved[0] }).loadPreferencesOnInit, false);

  // a guest: used, not stored
  host.savePreferences = async () => { throw new Error("denied"); };
  await timeline.openPreferencesDialog();
  assert.equal(warnings.length, 1);
});
