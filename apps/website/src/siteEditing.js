/**
 * @file siteEditing.js
 * @brief Record editing on the pages of a v4 website (plan 27n2): the edit pen of the modules and the action Add record.
 *
 * One provider per page. In the preview of the CMS designer the designer edits (Explorer's record editor, through
 * `window.hCmsDesigner` of the parent page). On a published page a logged-in user (one request: the current user of
 * `GET /sys?q={"t":"group"}`, as Explorer's UserGroupManager; a guest gets an error) edits in the record editor of
 * Heurist (`hclient/framecontent/recordEdit.php`) in a new tab, until the new editor edits all record types; the promise
 * of an edit ends when that tab is closed, so the module can load its records again.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-website
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

/** How often a record editor tab is checked for being closed (ms). */
export const EDITOR_POLL = 1000;

/** The providers by page (the runtime block of its configuration). */
const PROVIDERS = new WeakMap();

/**
 * The editing of a page, read once per page: null for a guest (or no way to edit).
 *
 * @param {object} config The configuration block of the page (`runtime`: database, baseUrl, apiBaseUrl, design).
 * @param {object} [env] `win` (window), `designer` (the hCmsDesigner of the parent page), `currentUser` () => Promise
 *        of the id of the user (tests).
 * @returns {Promise<{editRecord: Function, addRecord: Function}|null>}
 */
export function pageEditing(config, env = {}) {
  const runtime = config?.runtime && typeof config.runtime === 'object' ? config.runtime : null;
  if (!runtime) return Promise.resolve(null);
  let provider = PROVIDERS.get(runtime);
  if (!provider) {
    provider = makeEditing(runtime, env).catch(() => null);
    PROVIDERS.set(runtime, provider);
  }
  return provider;
}

async function makeEditing(runtime, { win = globalThis.window, designer = null, currentUser = null } = {}) {
  if (runtime.design) {
    // the preview of the designer: its record editor
    const host = designer;
    if (typeof host?.editRecord !== 'function') return null;
    return {
      editRecord: (id) => host.editRecord(Number(id)),
      addRecord: (recordType) => (typeof host.addRecord === 'function' ? host.addRecord(recordType) : null)
    };
  }
  const userId = await (currentUser || (() => loggedInUser(runtime)))();
  if (!(Number(userId) > 0)) return null;
  return {
    editRecord: (id) => openEditor(win, editorUrl(runtime, { recID: Number(id) })),
    addRecord: (recordType) => openEditor(win, editorUrl(runtime, { rec_rectype: String(recordType) }))
  };
}

/**
 * The id of the logged-in user of the database, 0 for a guest.
 *
 * @param {object} runtime
 * @returns {Promise<number>}
 */
export async function loggedInUser(runtime) {
  const base = runtime.apiBaseUrl || `${String(runtime.baseUrl || '/').replace(/\/?$/, '/')}api`;
  const query = new URLSearchParams({ q: JSON.stringify({ t: 'group' }), limit: '1', fields: 'role' });
  const response = await fetch(`${String(base).replace(/\/$/, '')}/${encodeURIComponent(runtime.database || '')}/sys?${query}`,
    { credentials: 'same-origin', headers: { Accept: 'application/json' } });
  if (!response.ok) return 0;
  const body = await response.json().catch(() => null);
  return Number(body?.meta?.currentUser?.id) || 0;
}

/**
 * The URL of the record editor of Heurist.
 *
 * @param {object} runtime `baseUrl`, `database`.
 * @param {{recID?: number, rec_rectype?: string}} params
 * @returns {string}
 */
export function editorUrl(runtime, params) {
  const query = new URLSearchParams({ db: runtime.database || '' });
  for (const [key, value] of Object.entries(params)) query.set(key, String(value));
  return `${String(runtime.baseUrl || '/').replace(/\/?$/, '/')}hclient/framecontent/recordEdit.php?${query}`;
}

/**
 * Open the record editor in a new tab; the promise ends when the tab is closed (`saved` unknown: true, the records are
 * loaded again).
 *
 * @param {Window} win
 * @param {string} url
 * @returns {Promise<{saved: boolean}>}
 */
export function openEditor(win, url) {
  const tab = win?.open?.(url, '_blank');
  if (!tab) return Promise.resolve({ saved: false });
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      if (!tab.closed) return;
      clearInterval(timer);
      resolve({ saved: true });
    }, EDITOR_POLL);
  });
}

/**
 * The bridge methods of a module for the editing of its page: the edit pen (`editRecord`, `canEditRecords`) and
 * `addRecord`; after an edit the module loads its records again (`refresh` of its public API).
 *
 * @param {{editRecord: Function, addRecord: Function}|null} editing
 * @param {() => object|null} moduleApi The public API of the module (after it is mounted).
 * @returns {object}
 */
export function editingBridge(editing, moduleApi) {
  if (!editing) return {};
  const after = (result) => {
    if (result?.saved !== false) Promise.resolve(moduleApi()?.refresh?.()).catch(() => {});
    return result;
  };
  return {
    canEditRecords: () => true,
    // not the system record types (map documents, layers ...): a website page edits records only
    canEditRecordType: () => false,
    editRecord: async (id) => after(await editing.editRecord(id)),
    addRecord: async (recordType) => after(await editing.addRecord(recordType))
  };
}
