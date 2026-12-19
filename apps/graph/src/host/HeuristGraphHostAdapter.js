/**
 * @file HeuristGraphHostAdapter.js
 * @brief Host bridge for embedded heurist-graph operation.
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

import { HostAdapter } from "#shared/host";

/** Host adapter for heurist-graph embedded in a legacy Heurist host. */
export class HeuristGraphHostAdapter extends HostAdapter {
  /**
   * @param {object} [options] Host adapter configuration.
   * @param {object|null} [options.bridge] Same-origin host bridge, when embedded in an iframe.
   * @param {string|null} [options.baseUrl] Base URL of the Heurist FrontController.
   * @param {string|null} [options.database] Target Heurist database name.
   * @param {Function|null} [options.fetchImpl] Fetch implementation to use instead of the global `fetch`.
   */
  constructor({ bridge = null, baseUrl = null, database = null, fetchImpl = null } = {}) {
    super({ bridge, baseUrl, database, fetchImpl, moduleType: "graph" });
  }

  /** Perform any asynchronous setup the host adapter requires. No-op for this host. */
  async initialize() {}

  /**
   * Ask the host to resolve human-readable descriptions for expansion rules.
   *
   * @param {Array<object>} rules Expansion rule definitions.
   * @returns {*} Described rules, or `rules` unchanged when the host doesn't support description.
   */
  describeRules(rules) { return this.bridge?.describeRules?.(rules) || rules; }

  /**
   * Ask the host to edit the active DataSource's expansion rules in its dialog.
   * The host applies the result back through `setDataSourceRules`.
   *
   * @returns {Promise<Array<object>|null>} Applied rules, or `null` when cancelled/unsupported.
   */
  async editRules() { return (await this.bridge?.editRules?.()) ?? null; }

  /**
   * Ask the host to save new expansion rules into the active DataSource and apply them.
   *
   * @param {Array<object>} rules New expansion rules.
   * @returns {Promise<Array<object>|null>} Applied rules, or `null` when unsupported.
   */
  async updateRules(rules) { return (await this.bridge?.updateRules?.(rules)) ?? null; }

  /**
   * Return optional capabilities: editing support, whether graph preferences/publishing are
   * configured, whether the host can display the active DataSource, and whether it lets
   * this view edit the DataSource's expansion rules (authors only).
   *
   * @returns {{editing: boolean, graphPreferences: boolean, graphPublishing: boolean, showDatasource?: boolean, rulesEditing?: boolean, rulesExpansion?: boolean}}
   */
  getCapabilities() {
    const showDatasource = typeof this.bridge?.showDatasource === "function";
    const rulesEditing = typeof this.bridge?.updateRules === "function" && this.bridge?.canEditRules?.() === true;
    // Quick and Smart expansion: also on a published page (rules of the visit only)
    const rulesExpansion = rulesEditing
      || (typeof this.bridge?.updateRules === "function" && this.bridge?.canExpandRules?.() === true);
    return {
      editing: this.supportsEditing(),
      graphPreferences: Boolean(this.baseUrl && this.database),
      graphPublishing: Boolean(this.baseUrl && this.database),
      ...(showDatasource ? { showDatasource: true } : {}),
      // a website page (plan 27l1 §3.4): Show data sends the records of the shown levels
      ...(showDatasource && this.bridge?.pageDataset === true ? { pageDataset: true } : {}),
      ...(rulesEditing ? { rulesEditing: true } : {}),
      ...(rulesExpansion ? { rulesExpansion: true } : {}),
      ...(this.supportsRefresh() ? { refresh: true } : {}),
    };
  }

  /**
   * Ask the host to activate and display the active DataSource.
   *
   * @param {object} source DataSource to show.
   * @returns {*} Result of the host bridge's call, or `undefined` when unsupported.
   */
  showDatasource(source) { return this.bridge?.showDatasource?.(source); }

  /**
   * Publish the current selection to the host's global selection channel.
   *
   * @param {Array<number>} recordIds Selected record IDs.
   * @returns {*} Result of the host's selection callback.
   */
  publishSelection(recordIds) {
    return this.bridge?.onSelection?.([...recordIds]);
  }

  /** Release any resources held by the adapter. No-op for this host. */
  async destroy() {}
}
