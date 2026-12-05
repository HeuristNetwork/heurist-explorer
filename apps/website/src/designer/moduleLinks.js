/**
 * @file moduleLinks.js
 * @brief The dialog *Module links* of the CMS designer (plan 27l1 §3.9): one table of all record modules of the page with
 *        where their records come from, what they do on a selection in another module and whether they share the
 *        selection. It reads the instance keys `records` / `selection` (cmsRecords.js); a pen in each row opens the same
 *        section *Records and selection* as the configuration of the module (no second form, no second storage).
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

import { $HR } from '#shared/ui';
import { cmsInstanceRecords } from '#shared/site/cmsRecords.js';
import { cmsSelectsRecordsOnly } from '#shared/site/cmsDocument.js';

/** Instance types listed in the dialog. */
export const MODULE_LINK_TYPES = Object.freeze(['explorer', 'data', 'map', 'timeline', 'graph', 'recordview']);

/**
 * The rows of the dialog: one per record module of the page.
 *
 * @param {Array<{instanceId: string, nodeId: string, name: string}>} items The modules in the order of the page tree.
 * @param {object} instances The instances of the page.
 * @param {Array<{id: string, label: string}>} sources The sources of the page (`links`, `filter:<id>`, `module:<id>`) with
 *        their labels.
 * @returns {Array<{instanceId: string, nodeId: string, name: string, type: string, from: string, onSelection: string,
 *          shares: boolean}>} `from` / `onSelection`: short texts, already translated.
 */
export function moduleLinkRows(items, instances, sources = []) {
  const labels = new Map(sources.map((term) => [term.id, term.label]));
  const names = new Map(items.map((item) => [item.instanceId, item.name]));
  const pageFilters = Object.values(instances || {}).filter((instance) => instance?.kind === 'widget' && instance?.type === 'filter').length;
  const rows = [];
  for (const item of items) {
    const instance = instances?.[item.instanceId];
    if (!instance || instance.kind !== 'module' || !MODULE_LINK_TYPES.includes(instance.type)) continue;
    const links = cmsInstanceRecords(instance, instances);
    const own = instance.type === 'explorer' ? 'Own filters' : (instance.type === 'recordview' ? 'Own record' : 'Own query');
    // the names of the form (27l1 review 1): Own query, Page search (a chosen Filter widget), Data of «module»
    const from = [];
    for (const token of links.from) {
      if (token === 'own') from.push($HR(own));
      else if (token === 'links' && instance.type !== 'explorer') from.push($HR('Page search'));
      else if (token === 'links') from.push(labels.get(token) || token);
      else if (token.startsWith('module:')) from.push(`${$HR('Data of')} ${names.get(token.slice(7)) || labels.get(token) || token}`);
      else if (token.startsWith('filter:') && links.from.filter((item) => item.startsWith('filter:')).length < pageFilters) {
        from.push(labels.get(token) || token);
      }
    }
    if (instance.type === 'recordview' && !links.from.length) from.push($HR('Selected record'));
    const onSelection = Object.entries(links.select || {}).map(([sourceId, action]) => {
      const what = action.rules ? `${$HR('Expansion rule')} (${$HR('level')} ${action.level})`
        : $HR(cmsSelectsRecordsOnly(action) ? 'Selected records' : 'Query');
      return `${$HR('Selection in')} ${names.get(sourceId) || sourceId}: ${what}`;
    });
    rows.push({
      instanceId: item.instanceId,
      nodeId: item.nodeId,
      name: item.name,
      type: instance.type,
      from: from.join(', ') || '—',
      onSelection: onSelection.join(', ') || '—',
      shares: links.selection
    });
  }
  return rows;
}

/**
 * The table of the dialog.
 *
 * @param {ReturnType<typeof moduleLinkRows>} rows
 * @param {(row: object) => void} onEdit The pen of a row.
 * @returns {HTMLElement}
 */
export function moduleLinksTable(rows, onEdit) {
  const content = document.createElement('div');
  content.className = 'h-cms-module-links';
  if (!rows.length) {
    const empty = document.createElement('div');
    empty.className = 'h-cms-style-note';
    empty.textContent = $HR('This page has no modules');
    content.append(empty);
    return content;
  }
  const table = document.createElement('table');
  table.className = 'h-cms-module-links-table';
  const head = document.createElement('tr');
  for (const label of ['Module', 'Records from', 'On selection', 'Shares selection', '']) {
    const cell = document.createElement('th');
    cell.textContent = label ? $HR(label) : '';
    head.append(cell);
  }
  const thead = document.createElement('thead');
  thead.append(head);
  const body = document.createElement('tbody');
  for (const row of rows) {
    const line = document.createElement('tr');
    for (const text of [row.name, row.from, row.onSelection, $HR(row.shares ? 'Yes' : 'No')]) {
      const cell = document.createElement('td');
      cell.textContent = text;
      line.append(cell);
    }
    const cell = document.createElement('td');
    line.append(cell);
    body.append(line);
    if (typeof onEdit !== 'function') continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'heurist-icon-button';
    button.title = $HR('Edit records and selection');
    button.setAttribute('aria-label', button.title);
    button.innerHTML = '<span class="fa-solid fa-pen" aria-hidden="true"></span>';
    button.addEventListener('click', () => onEdit(row));
    cell.append(button);
  }
  table.append(thead, body);
  const note = document.createElement('div');
  note.className = 'h-cms-style-note';
  note.textContent = $HR('A link is defined in the module that receives: its records from other modules (Show data) and its action on their selection.');
  content.append(table, note);
  return content;
}
