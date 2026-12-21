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
import { $HR } from '#shared/ui';
import { ownerSections } from '#shared/utils/ownerSections.js';
import { ownerScope } from '../core/UserGroupManager.js';

/** Key of the built-in workspace with every Query Source. */
export const ALL_SOURCES = 'all';

/** Key of the section with the workspaces of other users and groups. */
export const OTHER_USERS = 'others';

/**
 * SWITCHED OFF (Artem, 2026-12-21): the list of workspaces is a personal setting, so the workspaces of other users are not
 * shown there, also public ones. They are still in the Workspace manager and in the Filter element of the website designer.
 * To show them again as the last section "Other users" (with the owner names): `true`, nothing else is needed.
 */
export const SHOW_OTHER_USERS = false;

/** Saved workspaces of the database. */
export class WorkspaceManager {
  /**
   * @param {object} options
   * @param {object} options.apiClient HeuristApiClient.
   * @param {string} options.database Database name (scope of the stored choice).
   * @param {Function} options.dbDefsProvider Resolves HDbDefs.
   * @param {Function} options.getSource `(id) → object|null`, a Query Source of the loaded list (QuerySourceManager).
   * @param {() => object|null} [options.getUserData] UserGroupManager data: whose workspaces are listed; null for a guest.
   * @param {boolean} [options.showOthers] Also the workspaces of other users (SHOW_OTHER_USERS).
   * @param {Storage|null} [options.storage] Default `localStorage`.
   */
  constructor({ apiClient, database, dbDefsProvider, getSource, getUserData = () => null, showOthers = SHOW_OTHER_USERS, storage = null }) {
    this.getUserData = getUserData;
    this.showOthers = showOthers;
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

  /** @returns {Array<object>} The listed workspaces by name: of the user, their groups, Website filters and Everyone. */
  list() {
    return this.showOthers ? this.workspaces : this._own();
  }

  /** @private The workspaces that do not belong to other users or groups. */
  _own() {
    const scope = new Set(ownerScope(this.getUserData()));
    return this.workspaces.filter((workspace) => scope.has(workspace.ownerGroupId));
  }

  /**
   * The listed workspaces by owner (review 2026-12-21): the user, their groups, Website filters, Everyone; with `showOthers`
   * the ones of all other owners in one last section.
   *
   * @returns {Array<{key: string, label: string, items: Array<object>}>|null} null: a plain list is enough (a guest, or
   *   all of them belong to the user).
   */
  sections() {
    const userData = this.getUserData();
    const userId = Number(userData?.currentUserId) || 0;
    const listed = this.list();
    if (!userId || listed.every((workspace) => workspace.ownerGroupId === userId)) return null;
    const own = this._own();
    const others = listed.filter((workspace) => !own.includes(workspace));
    return [
      ...ownerSections(own, userData),
      ...(others.length ? [{ key: OTHER_USERS, label: $HR('Other users'), items: others }] : [])
    ];
  }

  /**
   * @param {string|number} key
   * @returns {object|null} A saved workspace, also one that is not listed (the Workspace manager, a website).
   */
  get(key) {
    return this.workspaces.find((workspace) => String(workspace.id) === String(key)) || null;
  }

  /** @returns {string} `all` or the id of the chosen workspace; `all` when that one was deleted or is not listed. */
  get currentKey() {
    let key = this._key ?? null;
    if (key === null) {
      try {
        key = this.storage?.getItem?.(this.storageKey) ?? null;
      } catch { /* storage may be unavailable */ }
    }
    return key && this.list().some((workspace) => String(workspace.id) === String(key)) ? String(key) : ALL_SOURCES;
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
