/**
 * @file graphConfigurationDefaults.js
 * @brief Canonical persisted heurist-graph configuration defaults.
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
export const HEURIST_GRAPH_OPTIONS_DEFAULTS = Object.freeze({
  ui: Object.freeze({
    // false: no control panel and no button to open it (like map and timeline)
    enabled: true,
    initiallyExpanded: false,
    showSourceHeader: false,
    showOptions: true,
    showPublish: true,
    showHelp: true,
    // the sections Nodes and Edges, Expansion Rules of the control panel (2026-12-18)
    showNodesEdges: true,
    showExpand: true,
    language: "auto",
  }),
  nativeControls: Object.freeze({
    zoom: true,
    pan: true,
    rearrange: true,
  }),
  interaction: Object.freeze({
    editEnabled: true,
    selectionEnabled: true,
    popupEnabled: true,
    // zoom to records selected in another module (2026-12-05)
    zoomToSelection: false,
  }),
});

export const HEURIST_GRAPH_CONFIG_DEFAULTS = Object.freeze({
  // heurist-graph (vis-network) appearance and limit defaults.
  defaults: Object.freeze({
    emptyResultMessage: "No records",
    maxNodes: 5000,
    maxEdges: 10000,
    gravity: "normal",
    // layouts to choose from; the first one at start (2026-12-18)
    layoutMode: Object.freeze(["forceAtlas2"]),
    movement: "once",
    scaling: true,
    showNodeLabels: true,
    showEdgeLabels: false,
    labelLength: 40,
    popupDelay: 1,
    popupTemplate: null,
    // a website page: every rule to the deepest level, at start and for every page search (2026-12-24)
    expandWhole: true,
  }),
});

/**
 * Build a fresh, mutable copy of the canonical default settings.
 *
 * @returns {{options: object, config: object}}
 */
export function createGraphConfigurationDefaults() {
  return {
    options: clone(HEURIST_GRAPH_OPTIONS_DEFAULTS),
    config: clone(HEURIST_GRAPH_CONFIG_DEFAULTS),
  };
}

/** Deep-clone a JSON-safe value. */
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
