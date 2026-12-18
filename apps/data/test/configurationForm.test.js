/**
 * @file configurationForm.test.js
 * @brief The configuration form JSON (plan 29) has the same keys and defaults as the module settings.
 */

import test from "node:test";
import assert from "node:assert/strict";
import form from "../src/ui/config/dataConfigurationForm.json" with { type: "json" };
import { createDataConfigurationDefaults } from "../src/ui/config/dataConfigurationDefaults.js";
import { assertFormMatchesDefaults } from "../../../shared/test/helpers/configurationForm.js";

test("the configuration form has every setting with its default", () => {
  assertFormMatchesDefaults(form, createDataConfigurationDefaults());
});

test("Preserve current state off: the page keeps the query only (2026-12-18)", async () => {
  const { dataConfiguration } = await import("../src/configuration.js");
  const state = { querySourceId: 5, query: "t:10", dataSource: { request: { q: "t:10" } }, title: "People", selection: [1], viewMode: "cards" };
  const page = dataConfiguration.preparePublication({ settings: {}, state, publish: { preserveState: false } }).state;
  assert.deepEqual(page, { querySourceId: 5, query: "t:10", dataSource: { request: { q: "t:10" } }, title: "People" });
  assert.equal(dataConfiguration.preparePublication({ settings: {}, state, publish: {} }).state, state);
});
