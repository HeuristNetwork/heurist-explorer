/**
 * @file configuration.js
 * @brief Configuration entry of heurist-graph (plan 29): the configuration form JSON, defaults and
 *        settings normalizer, without the module itself. Hosts (Explorer, the website editor)
 *        import it to show the module's configuration form.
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

import form from "./ui/config/graphConfigurationForm.json" with { type: "json" };
import { createGraphConfigurationDefaults } from "./ui/config/graphConfigurationDefaults.js";
import {
  normalizeGraphConfigurationSettings,
  serializeGraphConfigurationSettings,
} from "./ui/config/graphConfigurationSchema.js";

/**
 * The configuration of heurist-graph: form JSON, defaults, normalizer, serializer and the
 * publication option *Preserve current state* (`preparePublication`, run by heurist-explorer's
 * publication form: without it the page keeps only the query and its rules, `pageState`).
 */
export const graphConfiguration = Object.freeze({
  type: "graph",
  form,
  defaults: createGraphConfigurationDefaults,
  normalize: normalizeGraphConfigurationSettings,
  serialize: serializeGraphConfigurationSettings,
  preparePublication: ({ settings, state = null, publish = {} }) => ({
    settings,
    state: publish?.preserveState === false ? pageState(settings, state) : state,
  }),
});

/**
 * The state of a page published without *Preserve current state*: the source and its rules (2026-12-18). Without the
 * control panel also the current layout; such a page shows all nodes and edges to the deepest level (no saved level,
 * GraphApplication).
 *
 * @param {object} settings Settings of the page.
 * @param {object|null} state Publication state of the graph.
 * @returns {object} State of the page.
 */
function pageState(settings, state) {
  if (!state) return {};
  const { query = null, querySourceId = null, querySourceTitle = null, layout = null } = state;
  const rules = state.expansions?.rules;
  return {
    query, querySourceId, querySourceTitle,
    ...(settings?.options?.ui?.enabled === false ? { layout } : {}),
    ...(rules?.length ? { expansions: { rules } } : {}),
  };
}
