/**
 * @file graphConfigurationSchema.js
 * @brief Allowlist, normalization, and serialization for settings.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-graph
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */
import { normalizeLayouts } from "../../core/graphLayouts.js";
import { createGraphConfigurationDefaults } from "./graphConfigurationDefaults.js";
import {
  CONFIGURATION_MODES,
  boolean,
  boundedNumber,
  enumValue,
  nullableString,
  serializeConfigurationSettings,
  stringValue,
  unwrapSettings,
} from "./configurationUtils.js";

/**
 * Normalize a raw persisted-settings value against the canonical defaults.
 *
 * @param {object} [value] Raw settings value (or an envelope wrapping one).
 * @returns {{options: object, config: object}} Fully normalized settings.
 */
export function normalizeGraphConfigurationSettings(value = {}) {
  const defaults = createGraphConfigurationDefaults();
  const source = unwrapSettings(value);
  return {
    options: normalizeOptions(source.options || {}, defaults.options),
    config: normalizeConfig(source.config || {}, defaults.config),
  };
}

/**
 * Produce the versioned, JSON-safe settings envelope for persistence.
 *
 * @param {object} [value] Raw settings value to normalize and wrap.
 * @returns {object} Serializable settings envelope; see `serializeConfigurationSettings`.
 */
export function serializeGraphConfigurationSettings(value = {}) {
  return serializeConfigurationSettings(
    value,
    normalizeGraphConfigurationSettings,
  );
}

/**
 * Normalize a configuration-dialog mode to one of `CONFIGURATION_MODES`.
 *
 * @param {string} value Raw mode value.
 * @returns {string} Normalized mode; defaults to `'preferences'`.
 */
export function normalizeGraphConfigurationMode(value) {
  const mode = String(value || "preferences").toLowerCase();
  return CONFIGURATION_MODES.includes(mode) ? mode : "preferences";
}

/**
 * Normalize the `options` half of the settings envelope (UI/controls/interaction).
 *
 * @param {object} source Raw options value.
 * @param {object} defaults Default options to fall back to.
 * @returns {object} Normalized options.
 */
function normalizeOptions(source, defaults) {
  const ui = source.ui || {};
  const controls = source.nativeControls || {};
  const interaction = source.interaction || {};
  return {
    ui: {
      enabled: boolean(ui.enabled, defaults.ui.enabled),
      initiallyExpanded: boolean(
        ui.initiallyExpanded,
        defaults.ui.initiallyExpanded,
      ),
      showSourceHeader: boolean(
        ui.showSourceHeader,
        defaults.ui.showSourceHeader,
      ),
      showOptions: boolean(ui.showOptions, defaults.ui.showOptions),
      showPublish: boolean(ui.showPublish, defaults.ui.showPublish),
      showHelp: boolean(ui.showHelp, defaults.ui.showHelp),
      showNodesEdges: boolean(ui.showNodesEdges, defaults.ui.showNodesEdges),
      showExpand: boolean(ui.showExpand, defaults.ui.showExpand),
      language: enumValue(
        ui.language,
        ["auto", "eng", "fre", "ger", "por"],
        defaults.ui.language,
      ),
    },
    nativeControls: {
      zoom: boolean(controls.zoom, defaults.nativeControls.zoom),
      pan: boolean(controls.pan, defaults.nativeControls.pan),
      rearrange: boolean(controls.rearrange, defaults.nativeControls.rearrange),
    },
    interaction: {
      editEnabled: boolean(interaction.editEnabled, defaults.interaction.editEnabled),
      selectionEnabled: boolean(
        interaction.selectionEnabled,
        defaults.interaction.selectionEnabled,
      ),
      popupEnabled: boolean(
        interaction.popupEnabled,
        defaults.interaction.popupEnabled,
      ),
      zoomToSelection: boolean(
        interaction.zoomToSelection,
        defaults.interaction.zoomToSelection,
      ),
    },
  };
}

/**
 * Normalize the `config` half of the settings envelope (defaults), migrating legacy fields.
 *
 * @param {object} source Raw config value.
 * @param {object} defaults Default config to fall back to.
 * @returns {object} Normalized config.
 */
function normalizeConfig(source, defaults) {
  const configured = source.defaults || {};
  // Popup template: "none", "builtin" (the record view) or a Heurist report-template
  // name; empty - and the legacy "standard" - is Built-in (vis basic): title, record
  // ID and type (see normalizePopupMode in #shared/recordview/RecordPopupContent.js).
  const legacyTemplate = nullableString(configured.popupTemplate);
  const migratedTemplate =
    legacyTemplate && legacyTemplate !== "standard" ? legacyTemplate : null;
  return {
    defaults: {
      emptyResultMessage: stringValue(
        configured.emptyResultMessage,
        defaults.defaults.emptyResultMessage,
      ),
      maxNodes: enumValue(Number(configured.maxNodes), [1000, 2000, 5000], defaults.defaults.maxNodes),
      maxEdges: enumValue(Number(configured.maxEdges), [1000, 5000, 10000], defaults.defaults.maxEdges),
      gravity: enumValue(
        configured.gravity,
        ["loose", "normal", "tight"],
        defaults.defaults.gravity,
      ),
      // a list; one name in the settings stored before 2026-12-18
      layoutMode: normalizeLayouts(configured.layoutMode, defaults.defaults.layoutMode),
      movement: enumValue(configured.movement, ["continuous", "once"], configured.gravity === "off" ? "once" : defaults.defaults.movement),
      scaling: boolean(configured.scaling, defaults.defaults.scaling),
      showNodeLabels: boolean(configured.showNodeLabels, defaults.defaults.showNodeLabels),
      showEdgeLabels: boolean(configured.showEdgeLabels, defaults.defaults.showEdgeLabels),
      labelLength: boundedNumber(
        configured.labelLength,
        defaults.defaults.labelLength,
        20,
        100,
      ),
      popupDelay: boundedNumber(
        configured.popupDelay,
        defaults.defaults.popupDelay,
        1,
        5,
      ),
      // heurist-graph's node popup mode: "none", "builtin", a Heurist report
      // template name, or null for Built-in (vis basic).
      popupTemplate: migratedTemplate,
      expandWhole: boolean(configured.expandWhole, defaults.defaults.expandWhole),
    },
  };
}
