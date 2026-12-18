/**
 * @file graphLayouts.js
 * @brief The layouts of the graph, the layout it starts with and the control panel options of a runtime mode.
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

/** Layouts of the graph, in the order of the setting *Layout selector* (the same terms as in its form).
 * The id `automatic` is Barnes-Hut: the name in settings stored before ForceAtlas2 was added. */
export const GRAPH_LAYOUTS = Object.freeze([
  { id: "forceAtlas2", label: "ForceAtlas2" },
  { id: "automatic", label: "Gravity (Barnes-Hut)" },
  { id: "hierarchical-ud", label: "Hierarchical (top down)" },
  { id: "hierarchical-lr", label: "Hierarchical (left to right)" },
  { id: "record-types", label: "By record types" },
  { id: "grid", label: "Grid" },
]);

/**
 * @param {*} id Layout id.
 * @returns {boolean} Whether the graph has this layout.
 */
export function isGraphLayout(id) {
  return GRAPH_LAYOUTS.some((layout) => layout.id === id);
}

/**
 * The layouts to choose from: known ones, in the order of the form.
 *
 * @param {*} value List of layout ids, or one id (settings stored before 2026-12-18).
 * @param {string[]} [fallback] Layouts when the value has none.
 * @returns {string[]} At least one layout id.
 */
export function normalizeLayouts(value, fallback = ["forceAtlas2"]) {
  const chosen = Array.isArray(value) ? value : [value];
  const layouts = GRAPH_LAYOUTS.map((layout) => layout.id).filter((id) => chosen.includes(id));
  return layouts.length ? layouts : [...fallback];
}

/**
 * The layout the graph is shown with: the given one when it is selected in the settings, otherwise the first selected
 * one. Without the control panel the given one always (a page published in the current layout).
 *
 * @param {object} settings Normalized settings.
 * @param {string|null} [layout] Current layout, or the one of a published state.
 * @returns {string} Layout id.
 */
export function startLayout(settings, layout = null) {
  const layouts = normalizeLayouts(settings?.config?.defaults?.layoutMode);
  const allowed = layouts.includes(layout) || (settings?.options?.ui?.enabled === false && isGraphLayout(layout));
  return allowed ? layout : layouts[0];
}

/**
 * The control panel options of a runtime mode: in heurist-explorer (`main`) the panel with all its sections is always
 * there (2026-12-18); pages have their own settings.
 *
 * @param {object} ui Normalized `options.ui`.
 * @param {string} runtimeMode Runtime mode.
 * @returns {object} Options.
 */
export function graphUiOptions(ui, runtimeMode) {
  return runtimeMode === "main" ? { ...ui, enabled: true, showNodesEdges: true, showExpand: true } : ui;
}
