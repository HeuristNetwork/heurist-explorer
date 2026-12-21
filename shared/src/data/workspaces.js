/**
 * @file workspaces.js
 * @brief Workspaces (plan 21b): chosen lists of query sources and how HFilter shows them.
 *
 * A workspace is a Presentation set (2-1112) of kind workspace (term 2-10648). Its Configuration (2-1187) has the format
 * of the Filter widget (cmsFilterWidget.js) with query sources only: `{items: [{kind: 'source', id, title}], mode,
 * active, group, search}`; the order of `items` is the order shown.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { cmsFilterWidgetSettings, storedCmsFilterWidget } from '../site/cmsFilterWidget.js';
import { splitLanguage, valueInLanguage } from './recordEditValues.js';
import { presentationKindTerms } from '../widgets/presentation/presentationKinds.js';
import { storedTree, treeSources, workspaceTree } from './workspaceTree.js';

/** The presentation with folders, only for workspaces (the others: CMS_FILTER_WIDGET_MODES). */
export const WORKSPACE_TREE_MODE = 'tree';

/** The search and the filter by kind (setting `search`) are shown above more than so many query sources. */
export const WORKSPACE_SEARCH_MIN = 12;

/** Workspaces read at most. */
const WORKSPACE_LIMIT = 1000;

/**
 * Ids of the definitions of a workspace in this database.
 *
 * @param {object|null} dbdefs HDbDefs.
 * @returns {{rectype: number, name: number, configuration: number, type: number, term: number}} `term` 0: the database has
 *   no term Workspace (no workspaces can be saved).
 */
export function workspaceIds(dbdefs) {
  const id = (code) => Number(dbdefs?.dbconst?.(code)) || 0;
  return {
    rectype: id('RT_PRESENTATION_SET'), name: id('DT_NAME'), configuration: id('DT_CONFIGURATION'),
    type: id('DT_PRESENTATION_TYPE'), term: presentationKindTerms(dbdefs, ['workspace'])[0] || 0
  };
}

/**
 * @param {object|null} dbdefs HDbDefs.
 * @returns {boolean} Whether the database has the definitions of workspaces.
 */
export function hasWorkspaces(dbdefs) {
  return Object.values(workspaceIds(dbdefs)).every((id) => id > 0);
}

/**
 * The settings of a workspace normalized: query sources only; a new one is a list.
 *
 * @param {object|string|null} value Configuration (an object or its JSON text), or normalized settings.
 * @returns {{items: Array<{key: string, kind: string, id: number, title: string}>, tree: Array<object>,
 *   active: string|null, mode: string, group: boolean, search: boolean}} `items`: all query sources in the order shown;
 *   `tree`: the same with their folders (workspaceTree.js), shown in the mode `tree`.
 */
export function workspaceSettings(value = null) {
  let source = value;
  if (typeof value === 'string') {
    try {
      source = JSON.parse(value);
    } catch {
      source = null;
    }
  }
  source = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  const tree = workspaceTree(source.tree ?? source.items);
  const { preset: _preset, ...settings } = cmsFilterWidgetSettings({
    ...source,
    preset: null,
    mode: source.mode || 'list',
    items: treeSources(tree)
  });
  // folders and sections by owner exclude each other
  return { ...settings, tree, ...(source.mode === WORKSPACE_TREE_MODE ? { mode: WORKSPACE_TREE_MODE, group: false } : {}) };
}

/**
 * The Configuration to store; the folders are kept in every mode.
 *
 * @param {object} settings
 * @returns {object}
 */
export function storedWorkspace(settings) {
  const { tree, mode, ...rest } = workspaceSettings(settings);
  return { ...storedCmsFilterWidget({ ...rest, mode }), items: storedTree(tree), mode };
}

/**
 * The names to store: the new name, the stored translations (`fre:...`) kept.
 *
 * @param {string} title
 * @param {string[]} [names] Stored values of DT_NAME.
 * @returns {string[]}
 */
export function workspaceNames(title, names = []) {
  return [String(title).trim(), ...names.filter((name) => splitLanguage(name).lang)];
}

/**
 * The workspaces the user (or visitor) can read, by name; none without the definitions.
 *
 * @param {object} options
 * @param {object} options.apiClient HeuristApiClient.
 * @param {object|null} options.dbdefs HDbDefs.
 * @param {number|null} [options.id] Only this one.
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<Array<{id: number, title: string, names: string[], public: boolean, ownerGroupId: number|null,
 *   ownerName: string, settings: object}>>}
 */
export async function listWorkspaces({ apiClient, dbdefs, id = null, signal } = {}) {
  if (!hasWorkspaces(dbdefs)) return [];
  const ids = workspaceIds(dbdefs);
  const q = [{ t: String(ids.rectype) }, { [`f:${ids.type}`]: String(ids.term) }];
  if (id) q.push({ ids: String(Number(id)) });
  const payload = await apiClient.get('/records/', {
    query: {
      q, limit: WORKSPACE_LIMIT,
      fields: ['rec_ID', 'rec_Title', 'rec_NonOwnerVisibility', 'rec_OwnerUGrpID', 'rec_OwnerName', ids.name, ids.configuration].join(',')
    },
    signal
  });
  const values = (record, field) => [record.details?.[field]].flat().filter((value) => value != null)
    .map((value) => String(typeof value === 'object' ? value.value ?? '' : value));
  return ((payload?.data ?? payload)?.records || []).map((record) => {
    const names = values(record, ids.name);
    return {
      id: Number(record.rec_ID),
      title: valueInLanguage(names, '') || String(record.rec_Title || `#${record.rec_ID}`),
      names,
      public: record.rec_NonOwnerVisibility === 'public',
      ownerGroupId: record.rec_OwnerUGrpID == null ? null : Number(record.rec_OwnerUGrpID),
      ownerName: String(record.rec_OwnerName || ''),
      settings: workspaceSettings(values(record, ids.configuration)[0] ?? null)
    };
  }).sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
}

/**
 * One workspace; null when it was deleted or can not be read.
 *
 * @param {number} id Record id.
 * @param {{apiClient: object, dbdefs: object|null}} options
 * @returns {Promise<{id: number, title: string, names: string[], public: boolean, settings: object}|null>}
 */
export async function loadWorkspace(id, { apiClient, dbdefs }) {
  if (!(Number(id) > 0)) return null;
  return (await listWorkspaces({ apiClient, dbdefs, id })).find((item) => item.id === Number(id)) || null;
}

/**
 * Save a workspace: a new one is public, as the other Presentation sets; a stored one keeps its other fields.
 *
 * @param {{id?: number, title: string, names?: string[], settings: object}} workspace
 * @param {{apiClient: object, dbdefs: object}} options
 * @returns {Promise<number>} Its record id.
 */
export async function saveWorkspace(workspace, { apiClient, dbdefs }) {
  const ids = workspaceIds(dbdefs);
  const id = Number(workspace.id) || 0;
  const details = {
    [ids.name]: workspaceNames(workspace.title, workspace.names),
    [ids.type]: [ids.term],
    [ids.configuration]: [JSON.stringify(storedWorkspace(workspace.settings))]
  };
  const answer = id
    ? await apiClient.request(`/presentation/${id}`, { method: 'PATCH', body: { details } })
    : await apiClient.post('/presentation/0', { body: { rec_RecTypeID: ids.rectype, rec_NonOwnerVisibility: 'public', details } });
  const data = answer?.data ?? answer;
  return Number(data?.records?.[0]?.rec_ID ?? data?.recordId ?? id) || 0;
}
