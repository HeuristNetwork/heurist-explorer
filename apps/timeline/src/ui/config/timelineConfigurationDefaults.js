/**
 * @file timelineConfigurationDefaults.js
 * @brief Canonical persisted heurist-timeline configuration defaults (plan 29).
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

/**
 * Maximum zoom out: 20 000 years in milliseconds. The timeline is distorted beyond it (2026-12-16; it was 500 000);
 * geological dates need their own extent later.
 */
export const TIMELINE_ZOOM_MAX = 31536000000 * 20000;

/** One unit of the zoom limits in milliseconds (a month = 30 days, a year = 365 days). */
export const TIMELINE_ZOOM_UNITS = Object.freeze({
  millennia: 31536000000 * 1000,
  centuries: 31536000000 * 100,
  decades: 31536000000 * 10,
  years: 31536000000,
  months: 86400000 * 30,
  days: 86400000,
  hours: 3600000,
});

/** Allowed values of the record limit per band (the same as the map). */
export const TIMELINE_FEATURE_LIMITS = Object.freeze([500, 1000, 2000, 5000, 7500]);

export const HEURIST_TIMELINE_OPTIONS_DEFAULTS = Object.freeze({
  ui: Object.freeze({
    enabled: true,
    initiallyExpanded: false,
    showSourceHeader: false,
    // the documents listed in the control panel (plan 44, as in the map)
    showCurrentDocument: true,
    showMapDocuments: true,
    showOptions: true,
    showPublish: true,
    showHelp: true,
    language: "auto",
  }),
  timeline: Object.freeze({
    labelMode: "full",
    labelPosition: "bar",
    orientation: "both",
    stack: true,
    // items close at the current zoom are drawn as one item with their number (plan 44)
    compact: false,
    showToolbar: true,
    // date beside the toolbar: "center" (with a line in the centre of the timeline) or "range" (2026-12-16)
    dateMode: "center",
    zoomMax: TIMELINE_ZOOM_MAX,
    // icon of the record type before the label (.htl-marker)
    showRectypeIcon: true,
    // no band labels (.vis-labelset) on the left
    hideBandLabels: false,
    // scroll limits (2026-12-03): years, null = no limit; limitToExtent keeps the view on the extent of the items
    minYear: null,
    maxYear: null,
    limitToExtent: false,
    // zoom limits: one of TIMELINE_ZOOM_UNITS, "" = no limit
    zoomInLimit: "",
    zoomOutLimit: "",
    // records loaded per band (as the map, 2026-12-03); a band's own limit wins
    maxAllowedFeatures: 1000,
  }),
  mapDocuments: Object.freeze({
    allowed: null,
    // null: the Workspace / Filtered Result
    initiallyActive: null,
    // website page: the same map document as the map; the current result as one more band of the document (plan 44)
    syncWithMap: true,
    resultOverlay: false,
  }),
  behaviour: Object.freeze({
    // fit the items into the view when the timeline starts
    zoomToExtent: true,
    // centuries and millennia from year 1: the 20th century = 1901-2000; off: 1900-1999 (2026-12-16)
    strictCentury: false,
  }),
  interaction: Object.freeze({
    // Edit of map documents and layers (as in the other modules, plan 29)
    editEnabled: true,
    // zoom to records selected in another module (2026-12-05)
    zoomToSelection: false,
  }),
});

// the timeline has no content defaults yet; kept for the common {options, config} envelope
export const HEURIST_TIMELINE_CONFIG_DEFAULTS = Object.freeze({});

/**
 * Build a fresh, mutable copy of the canonical default settings.
 *
 * @returns {{options: object, config: object}}
 */
export function createTimelineConfigurationDefaults() {
  return {
    options: clone(HEURIST_TIMELINE_OPTIONS_DEFAULTS),
    config: clone(HEURIST_TIMELINE_CONFIG_DEFAULTS),
  };
}

/** Deep-clone a JSON-safe value. */
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
