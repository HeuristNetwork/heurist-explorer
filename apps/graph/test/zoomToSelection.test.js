/**
 * @file zoomToSelection.test.js
 * @brief Graph Zoom to selection (2026-12-05): the native fit on the selected nodes, the button of the zoom group and
 * the option interaction.zoomToSelection for records selected in another module.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { installFakeDom } from "../../../shared/test/helpers/fakeDom.js";

installFakeDom();
const { GraphApplication } = await import("../src/core/GraphApplication.js");
const { zoomToNodes } = await import("../src/engine/visnetwork/NavControls.js");
const { normalizeGraphConfigurationSettings } = await import("../src/ui/config/graphConfigurationSchema.js");

test("zoomToNodes: fit on the selected nodes, not closer than their natural size", () => {
  const fits = [];
  const network = { getSelectedNodes: () => [4, 9], fit: (options) => fits.push(options) };
  assert.equal(zoomToNodes(network), true);
  assert.deepEqual(fits[0].nodes, [4, 9]);
  assert.equal(fits[0].maxZoomLevel, 1);
  assert.equal(zoomToNodes({ getSelectedNodes: () => [], fit: () => fits.push("no") }), false);
  assert.equal(fits.length, 1, "nothing selected: no zoom");
});

/** A graph application without a view: the engine counts its zooms. */
function graphWith(interaction) {
  const app = Object.create(GraphApplication.prototype);
  const zooms = [];
  app.config = { persistedSettings: { options: { interaction } } };
  app.engine = { setSelection: async () => {}, zoomToSelection: async () => zooms.push(true) };
  app.dispatchEvent = () => true;
  return { app, zooms };
}

test("an external selection zooms only with the option; not an empty one, not the own selection", async () => {
  const on = graphWith({ zoomToSelection: true });
  await on.app.setSelection([4], { external: true });
  await on.app.setSelection([], { external: true });
  await on.app.setSelection([4], { fromEngine: true });
  await on.app.setSelection([4]);
  assert.equal(on.zooms.length, 1);
  const off = graphWith({ zoomToSelection: false });
  await off.app.setSelection([4], { external: true });
  assert.equal(off.zooms.length, 0);
});

test("the option has its default and is kept", () => {
  assert.equal(normalizeGraphConfigurationSettings({}).options.interaction.zoomToSelection, false);
  assert.equal(normalizeGraphConfigurationSettings({ options: { interaction: { zoomToSelection: true } } })
    .options.interaction.zoomToSelection, true);
});
