/**
 * @file WorkspaceManager.js
 * @brief The saved workspaces of the Query Sources list (plan 21b) and the one chosen in this browser.
 *
 * A workspace is a list of query sources kept in the database (shared/src/data/workspaces.js). Built-in ones have no
 * record: "all" (every Query Source) is here the key when no saved one is chosen; "Selected" is the per-browser
 * ExplorerWorkspace, opened with its own toolbar button, so it is never the stored choice.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-explorer
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { querySourceKindFields } from '#shared/data/querySourceKinds.js';
import { hasWorkspaces, listWorkspaces } from '#shared/data/workspaces.js';
import { querySourceInfo } from '#shared/site/cmsFilterWidget.js';

/** Key of the built-in workspace with every Query Source. */
export const ALL_SOURCES = 'all';

/** Saved workspaces of the database. */
export class WorkspaceManager {
  /**
   * @param {object} options
   * @param {object} options.apiClient HeuristApiClient.
   * @param {string} options.database Database name (scope of the stored choice).
   * @param {Function} options.dbDefsProvider Resolves HDbDefs.
   * @param {Function} options.getSource `(id) → object|null`, a Query Source of the loaded list (QuerySourceManager).
   * @param {Storage|null} [options.storage] Default `localStorage`.
   */
  constructor({ apiClient, database, dbDefsProvider, getSource, storage = null }) {
    this.apiClient = apiClient;
    this.dbDefsProvider = dbDefsProvider;
    this.getSource = getSource;
    this.storage = storage ?? defaultStorage();
    this.storageKey = `heurist.explorer.${encodeURIComponent(String(database || 'default'))}.currentWorkspace`;
    this.available = false;
    this.workspaces = [];
    this._others = new Map();
  }

  /**
   * Read the workspaces, and those of their query sources that are not in the loaded list (other owners).
   *
   * @returns {Promise<Array<object>>}
   */
  async load() {
    const dbdefs = await this.dbDefsProvider();
    this.available = hasWorkspaces(dbdefs);
    const workspaces = this.available ? await listWorkspaces({ apiClient: this.apiClient, dbdefs }) : [];
    const missing = workspaces.flatMap((workspace) => workspace.settings.items.map((item) => item.id))
      .filter((id) => !this.getSource(id));
    this._others = await querySourceInfo(this.apiClient, missing, Number(dbdefs?.dbconst?.('DT_NAME')) || 0,
      querySourceKindFields(dbdefs));
    this.workspaces = workspaces;
    return workspaces;
  }

  /** @returns {Array<object>} The workspaces by name. */
  list() {
    return this.workspaces;
  }

  /**
   * @param {string|number} key
   * @returns {object|null} A saved workspace.
   */
  get(key) {
    return this.workspaces.find((workspace) => String(workspace.id) === String(key)) || null;
  }

  /** @returns {string} `all` or the id of the chosen workspace; `all` when that one was deleted. */
  get currentKey() {
    let key = this._key ?? null;
    if (key === null) {
      try {
        key = this.storage?.getItem?.(this.storageKey) ?? null;
      } catch { /* storage may be unavailable */ }
    }
    return key && this.get(key) ? String(key) : ALL_SOURCES;
  }

  /** @param {string|number} key `all` or the id of a workspace; kept for the next visit. */
  setCurrent(key) {
    this._key = String(key);
    try {
      this.storage?.setItem?.(this.storageKey, this._key);
    } catch { /* storage may be unavailable */ }
  }

  /**
   * The query sources of a workspace in its order; deleted and unreadable ones are left out.
   *
   * @param {string|number} key
   * @returns {Array<{key: string, id: number, title: string, ownerGroupId: number|null}>}
   */
  items(key) {
    return (this.get(key)?.settings.items || []).map(({ key: itemKey, id }) => {
      const listed = this.getSource(id);
      const other = this._others.get(id);
      if (!listed && !other) return null;
      return {
        ...other,
        ...listed,
        key: itemKey,
        id,
        ownerGroupId: listed?.ownerGroupId ?? other?.ownerGroupId ?? null
      };
    }).filter(Boolean);
  }
}

/** @returns {Storage|null} `localStorage` when accessible. */
function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
