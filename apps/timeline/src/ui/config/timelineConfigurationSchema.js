/**
 * @file timelineConfigurationSchema.js
 * @brief Allowlist, normalization, and serialization for heurist-timeline settings (plan 29).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-timeline
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */
import { TIMELINE_FEATURE_LIMITS, TIMELINE_ZOOM_UNITS, createTimelineConfigurationDefaults } from "./timelineConfigurationDefaults.js";
import {
  CONFIGURATION_MODES,
  boolean,
  boundedNumber,
  enumValue,
  nullableIdentifier,
  nullableList,
  serializeConfigurationSettings,
  unwrapSettings,
} from "./configurationUtils.js";

const LABEL_MODES = ["full", "truncate", "hidden"];
const LABEL_POSITIONS = ["bar", "above"];
const ORIENTATIONS = ["both", "top", "bottom"];
const DATE_MODES = ["center", "range"];
const ZOOM_LIMITS = ["", ...Object.keys(TIMELINE_ZOOM_UNITS)];
const LANGUAGES = ["auto", "eng", "fre", "ger", "por"];

/**
 * Normalize a raw persisted-settings value against the canonical defaults. Settings
 * saved before the envelope (the timeline options at the top level) are read too.
 *
 * @param {object} [value] Raw settings value (or an envelope wrapping one).
 * @returns {{options: object, config: object}} Fully normalized settings.
 */
export function normalizeTimelineConfigurationSettings(value = {}) {
  const defaults = createTimelineConfigurationDefaults();
  const source = unwrapSettings(value);
  const options = unwrapSettings(source.options);
  // early timeline settings: {labelMode, stack, ...} without options.timeline
  const timeline = unwrapSettings(options.timeline ?? (source.options ? {} : source));
  return {
    options: {
      ui: normalizeUi(unwrapSettings(options.ui ?? source.ui), defaults.options.ui),
      timeline: normalizeTimeline(timeline, defaults.options.timeline),
      mapDocuments: {
        allowed: nullableList(options.mapDocuments?.allowed, { numeric: true }),
        initiallyActive: initialDocument(options.mapDocuments?.initiallyActive),
        syncWithMap: boolean(options.mapDocuments?.syncWithMap, defaults.options.mapDocuments.syncWithMap),
        resultOverlay: boolean(options.mapDocuments?.resultOverlay, defaults.options.mapDocuments.resultOverlay),
      },
      behaviour: {
        zoomToExtent: boolean(options.behaviour?.zoomToExtent, defaults.options.behaviour.zoomToExtent),
        strictCentury: boolean(options.behaviour?.strictCentury, defaults.options.behaviour.strictCentury),
      },
      interaction: {
        editEnabled: boolean(options.interaction?.editEnabled, defaults.options.interaction.editEnabled),
        zoomToSelection: boolean(options.interaction?.zoomToSelection, defaults.options.interaction.zoomToSelection),
      },
    },
    config: {},
  };
}

/**
 * Produce the versioned, JSON-safe settings envelope for persistence.
 *
 * @param {object} [value] Raw settings value to normalize and wrap.
 * @returns {object} Serializable settings envelope; see `serializeConfigurationSettings`.
 */
export function serializeTimelineConfigurationSettings(value = {}) {
  return serializeConfigurationSettings(value, normalizeTimelineConfigurationSettings);
}

/**
 * Normalize a configuration-dialog mode to one of `CONFIGURATION_MODES`.
 *
 * @param {string} value Raw mode value.
 * @returns {string} Normalized mode; defaults to `'preferences'`.
 */
export function normalizeTimelineConfigurationMode(value) {
  const mode = String(value || "preferences").toLowerCase();
  return CONFIGURATION_MODES.includes(mode) ? mode : "preferences";
}

/** The document of the start; null (also `dynamic` of older settings): the Workspace / Filtered Result. */
function initialDocument(value) {
  const id = nullableIdentifier(value, { allowDynamic: true });
  return id === "dynamic" ? null : id;
}

/** Normalize `options.ui` (control panel icons, header, language). */
function normalizeUi(ui, defaults) {
  return {
    // the control panel and its toggle (27q3 §13, 2026-11-27); a story map's own timeline has none
    enabled: boolean(ui.enabled, defaults.enabled),
    initiallyExpanded: boolean(ui.initiallyExpanded, defaults.initiallyExpanded),
    showSourceHeader: boolean(ui.showSourceHeader, defaults.showSourceHeader),
    showCurrentDocument: boolean(ui.showCurrentDocument, defaults.showCurrentDocument),
    showMapDocuments: boolean(ui.showMapDocuments, defaults.showMapDocuments),
    showOptions: boolean(ui.showOptions, defaults.showOptions),
    showPublish: boolean(ui.showPublish, defaults.showPublish),
    showHelp: boolean(ui.showHelp, defaults.showHelp),
    language: enumValue(ui.language, LANGUAGES, defaults.language),
  };
}

/** Normalize `options.timeline` (labels, axis, stacking, zoom). */
function normalizeTimeline(timeline, defaults) {
  return {
    labelMode: enumValue(timeline.labelMode, LABEL_MODES, defaults.labelMode),
    labelPosition: enumValue(timeline.labelPosition, LABEL_POSITIONS, defaults.labelPosition),
    orientation: enumValue(timeline.orientation, ORIENTATIONS, defaults.orientation),
    stack: boolean(timeline.stack, defaults.stack),
    compact: boolean(timeline.compact, defaults.compact),
    showToolbar: boolean(timeline.showToolbar, defaults.showToolbar),
    dateMode: enumValue(timeline.dateMode, DATE_MODES, defaults.dateMode),
    zoomMax: Number(timeline.zoomMax) > 0 ? boundedNumber(timeline.zoomMax, defaults.zoomMax, 1, defaults.zoomMax) : defaults.zoomMax,
    showRectypeIcon: boolean(timeline.showRectypeIcon, defaults.showRectypeIcon),
    hideBandLabels: boolean(timeline.hideBandLabels, defaults.hideBandLabels),
    minYear: year(timeline.minYear),
    maxYear: year(timeline.maxYear),
    limitToExtent: boolean(timeline.limitToExtent, defaults.limitToExtent),
    zoomInLimit: enumValue(timeline.zoomInLimit, ZOOM_LIMITS, defaults.zoomInLimit),
    zoomOutLimit: enumValue(timeline.zoomOutLimit, ZOOM_LIMITS, defaults.zoomOutLimit),
    maxAllowedFeatures: enumValue(Number(timeline.maxAllowedFeatures), TIMELINE_FEATURE_LIMITS, defaults.maxAllowedFeatures),
  };
}

/** A year of a scroll limit (negative = BCE), null when empty or not a whole number. */
function year(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}
