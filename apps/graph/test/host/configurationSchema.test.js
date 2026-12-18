/**
 * @file configurationSchema.test.js
 * @brief Tests configuration normalization and serialization.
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
import form from "../../src/ui/config/graphConfigurationForm.json" with { type: "json" };
import { describeConfigurationForm } from "../../../../shared/src/data/moduleConfigurationForm.js";
import assert from "node:assert/strict";
import { createGraphConfigurationDefaults } from "../../src/ui/config/graphConfigurationDefaults.js";
import {
  normalizeGraphConfigurationSettings,
  serializeGraphConfigurationSettings,
} from "../../src/ui/config/graphConfigurationSchema.js";
import {
  CONFIGURATION_FORMAT,
  CONFIGURATION_VERSION,
} from "../../src/ui/config/configurationUtils.js";

test("graph configuration defaults expose the requested controls", () => {
  const value = createGraphConfigurationDefaults();
  assert.equal(value.options.ui.language, "auto");
  assert.equal(value.options.ui.showSourceHeader, false, "no header by default (2026-10-14)");
  assert.equal(value.options.ui.showExpand, true);
  assert.equal(value.options.nativeControls.zoom, true);
  assert.equal(value.options.nativeControls.pan, true);
  assert.equal(value.options.nativeControls.rearrange, true);
  assert.equal(value.config.defaults.maxNodes, 5000);
  assert.equal(value.config.defaults.maxEdges, 10000);
  assert.deepEqual(value.config.defaults.layoutMode, ["forceAtlas2"]);
  assert.equal(value.config.defaults.popupTemplate, null);
});

test("node and edge limits accept only the configured choices", () => {
  assert.equal(
    normalizeGraphConfigurationSettings({
      config: { defaults: { maxNodes: 2000 } },
    }).config.defaults.maxNodes,
    2000,
  );
  assert.equal(
    normalizeGraphConfigurationSettings({
      config: { defaults: { maxNodes: 10000 } },
    }).config.defaults.maxNodes,
    5000,
  );
  assert.equal(
    normalizeGraphConfigurationSettings({
      config: { defaults: { maxEdges: 42 } },
    }).config.defaults.maxEdges,
    10000,
  );
});

test("publication mode: no editing and no module menus; selection and popups stay (form, plan 29)", () => {
  const forced = Object.fromEntries(describeConfigurationForm(form, { mode: "publication" })
    .filter((row) => row.forced).map((row) => [row.key, row.forced.value]));
  assert.equal(forced["options.interaction.editEnabled"], false);
  assert.equal("options.interaction.selectionEnabled" in forced, false, "selection stays editable (2026-10-28)");
  assert.equal(forced["options.ui.showOptions"], false);
  assert.equal("options.interaction.popupEnabled" in forced, false, "popups stay editable");
});

test("normalization drops unknown keys", () => {
  const value = normalizeGraphConfigurationSettings({
    options: {
      accessToken: "discard",
      interaction: { selectionEnabled: false },
    },
    callback() {},
  });
  assert.equal(value.options.accessToken, undefined);
  assert.equal(value.options.interaction.persistentSelectionEnabled, undefined);
  assert.equal(value.options.interaction.selectionEnabled, false);
});

test("legacy popupTemplate migrates to the node popup template and 'standard' means built-in", () => {
  const migrated = normalizeGraphConfigurationSettings({
    config: { defaults: { popupTemplate: "legacy.tpl" } },
  });
  assert.equal(migrated.config.defaults.popupTemplate, "legacy.tpl");

  const standard = normalizeGraphConfigurationSettings({
    config: { defaults: { popupTemplate: "standard" } },
  });
  assert.equal(standard.config.defaults.popupTemplate, null);
});

test("heurist-graph appearance defaults are allowlisted and clamped", () => {
  const value = normalizeGraphConfigurationSettings({
    config: {
      defaults: {
        gravity: "tight",
        scaling: false,
        labelLength: 15,
        popupDelay: 9,
      },
    },
  });
  assert.equal(value.config.defaults.gravity, "tight");
  assert.equal(value.config.defaults.scaling, false);
  assert.equal(value.config.defaults.labelLength, 20);
  assert.equal(value.config.defaults.popupDelay, 5);

  const defaults = normalizeGraphConfigurationSettings({});
  assert.equal(defaults.config.defaults.gravity, "normal");
  assert.equal(defaults.config.defaults.scaling, true);
  assert.equal(defaults.config.defaults.labelLength, 40);
  assert.equal(defaults.config.defaults.popupDelay, 1);
  assert.equal(defaults.config.defaults.popupTemplate, null);

  const invalidGravity = normalizeGraphConfigurationSettings({
    config: { defaults: { gravity: "extreme" } },
  });
  assert.equal(invalidGravity.config.defaults.gravity, "normal");
});

test("published UI language is restricted to available locale resources", () => {
  assert.equal(
    normalizeGraphConfigurationSettings({ options: { ui: { language: "fre" } } })
      .options.ui.language,
    "fre",
  );
  assert.equal(
    normalizeGraphConfigurationSettings({ options: { ui: { language: "spa" } } })
      .options.ui.language,
    "auto",
  );
});

test("serializer creates the heurist-graph settings envelope", () => {
  const value = serializeGraphConfigurationSettings({
    options: { nativeControls: { zoom: false } },
  });
  assert.equal(value.format, CONFIGURATION_FORMAT);
  assert.equal(value.version, CONFIGURATION_VERSION);
  assert.equal(value.options.nativeControls.zoom, false);
});

test("label visibility and disabled gravity survive serialization", () => {
  const defaults = normalizeGraphConfigurationSettings({}).config.defaults;
  assert.equal(defaults.showNodeLabels, true);
  assert.equal(defaults.showEdgeLabels, false);
  const settings = { config: { defaults: { gravity: "off", showNodeLabels: false, showEdgeLabels: true } } };
  const result = normalizeGraphConfigurationSettings(serializeGraphConfigurationSettings(settings));
  assert.equal(result.config.defaults.gravity, "normal");
  assert.equal(result.config.defaults.movement, "once");
  assert.equal(result.config.defaults.showNodeLabels, false);
  assert.equal(result.config.defaults.showEdgeLabels, true);
});
