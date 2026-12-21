/**
 * @file WorkspaceEditor.js
 * @brief The editor of a workspace (plan 21b): its name, its query sources in their order, and how they are shown.
 *
 * An HEditForm in a dialog. The query sources are chosen in the record manager or taken from the per-browser set
 * "Selected"; the tree gives their order (drag and drop) and takes them off the list. Below it: for whom they are visible. Owner and visibility are changed with Properties in the Workspace manager.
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

import { $HR, HMsg } from '#shared/ui';
import { QUERY_CHOICE_FILTER_THRESHOLD } from '#shared/data/queryChoices.js';
import { askChoice } from '#shared/ui/askChoice.js';
import { removeNode, storedTree, treeSources } from '#shared/data/workspaceTree.js';
import { WORKSPACE_SEARCH_MIN, WORKSPACE_TREE_MODE } from '#shared/data/workspaces.js';
import { openEditFormDialog } from '#shared/widgets/edit-form/editFormDialog.js';
import { watchSameName } from '#shared/widgets/edit-form/sameNameWarning.js';
import { FORM_FIELD_CLASS, FORM_LABEL_CLASS } from '#shared/widgets/form/formLayout.js';
import { WorkspaceTreeEditor } from './WorkspaceTreeEditor.js';
import './WorkspaceEditor.css';

/**
 * Edit a workspace.
 *
 * @param {object} options
 * @param {{id?: number, title?: string, names?: string[], settings: object}} options.workspace `id` 0: a new one.
 * @param {Array<{id: number, title: string}>} [options.selected] The query sources of "Selected".
 * @param {() => Promise<number[]|null>} [options.browseSources] The record manager: ids of the chosen query sources.
 * @param {(ids: number[]) => Promise<Map<number, object>>} options.readSources querySourceInfo: current names and visibility;
 *        a source that was deleted or can not be read is not in the result.
 * @param {string[]} [options.otherNames] Names of the other workspaces: a warning when the name is one of them.
 * @param {(workspace: object) => Promise<number>} options.save Writes it; its record id. An error keeps the dialog open.
 * @returns {Promise<number|null>} The record id; null when cancelled.
 */
export async function openWorkspaceEditor({ workspace, selected = [], browseSources = null, readSources, otherNames = [], save }) {
  const settings = workspace.settings;
  const sourceIds = (sources) => sources.map((node) => node.id);
  let info = await readSources(sourceIds(settings.items));
  // sources that were deleted or that the user can not read: off the list at once, stored with Save (review 4)
  const missing = settings.items.filter((node) => !info.has(node.id));
  const nodes = missing.reduce((kept, node) => removeNode(kept, node.key), settings.tree);
  let list = null;
  let hint = null;
  let savedId = null;

  const title = (node) => info.get(node.id)?.title || node.title;
  const activeTerms = (sources) => sources.map((node) => ({ id: node.key, label: title(node) }));

  // other sources in the list: their names, the hint and "Active on start"
  const sourcesChanged = async (form, sources) => {
    const { active } = form.getValues();
    info = await readSources(sourceIds(sources));
    hint.textContent = visibilityHint(sourceIds(sources), info);
    await form.updateField('active', { terms: activeTerms(sources) });
    await form.setValue('active', sources.some((node) => node.key === String(active)) ? String(active) : null);
  };

  const actionButton = (icon, label, run) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'h-btn h-compact';
    const glyph = document.createElement('span');
    glyph.className = `fa-solid ${icon}`;
    glyph.setAttribute('aria-hidden', 'true');
    element.append(glyph, ` ${$HR(label)}`);
    element.addEventListener('click', async () => {
      element.disabled = true;
      try {
        await run();
      } catch (error) {
        HMsg.showMsgErr?.(error?.message || String(error));
      } finally {
        element.disabled = false;
      }
    });
    return element;
  };

  await openEditFormDialog({
    title: workspace.id ? 'Edit workspace' : 'New workspace',
    className: 'h-workspace-editor',
    form: workspaceForm(activeTerms(treeSources(nodes))),
    values: {
      title: workspace.title || '', mode: settings.mode, group: settings.group, search: settings.search,
      active: missing.some((node) => node.key === settings.active) ? null : settings.active
    },
    onReady: (form) => {
      watchSameName(form, 'title', otherNames);
      const row = document.createElement('div');
      row.className = `h-edit-field ${FORM_FIELD_CLASS} is-required`;
      const header = document.createElement('div');
      header.className = `h-edit-field-header ${FORM_LABEL_CLASS}`;
      const label = document.createElement('label');
      label.className = 'h-edit-field-label';
      label.textContent = $HR('Query Sources');
      header.append(label);
      const content = document.createElement('div');
      const bar = document.createElement('div');
      bar.className = 'h-workspace-editor-buttons';
      if (typeof browseSources === 'function') {
        bar.append(actionButton('fa-table-list', 'Select Query Sources', async () => list.addSources(await browseSources() || [])));
      }
      bar.append(actionButton('fa-xmark', 'Clear all', async () => {
        if (!list.nodes.length) return;
        const answer = await askChoice('Remove all Query Sources and folders from the list?', $HR('Clear all'), [['clear', $HR('Clear all')]]);
        if (answer === 'clear') await list.setNodes([]);
      }));
      bar.append(actionButton('fa-folder-plus', 'Add folder', () => list.addFolder()));
      if (selected.length) {
        bar.append(actionButton('fa-object-group', 'Add from Selected', () => list.addSources(selected.map((item) => item.id))));
      }
      const host = document.createElement('div');
      host.className = 'h-workspace-editor-order';
      hint = document.createElement('p');
      hint.className = 'h-workspace-editor-hint h-muted';
      hint.textContent = visibilityHint(sourceIds(treeSources(nodes)), info);
      content.append(bar, host, hint);
      if (missing.length) {
        const note = document.createElement('p');
        note.className = 'h-workspace-editor-missing';
        note.textContent = `${$HR('Removed from the list, because deleted or not available to you:')} ${missing.map((node) => node.title).join(', ')}`;
        content.append(note);
      }
      row.append(header, content);
      form.getSlot('order').append(row);
      list = new WorkspaceTreeEditor().attach(host, {
        nodes,
        label: title,
        // folders are shown only in a tree
        onFolder: () => form.setValue('mode', WORKSPACE_TREE_MODE),
        onChange: (sources) => sourcesChanged(form, sources)
      }).render();
    },
    buttons: [{ id: 'save', label: 'Save', primary: true }, { id: 'cancel', label: 'Cancel' }],
    onAction: async (action, values) => {
      if (!list.sources().length) {
        HMsg.showMsgErr?.($HR('Select at least one Query Source'));
        return false;
      }
      try {
        savedId = await save({
          id: workspace.id || 0,
          title: String(values.title || '').trim(),
          names: workspace.names || [],
          settings: {
            items: storedTree(list.nodes, title),
            mode: values.mode,
            group: values.group === true,
            search: values.search === true,
            active: values.active || null
          }
        });
        return true;
      } catch (error) {
        HMsg.showMsgErr?.(error?.payload?.message || error?.message || String(error));
        return false;
      }
    }
  });
  await list?.destroy();
  return savedId;
}

/** How many names the hint gives for one group of users. */
const HINT_NAMES = 5;

/**
 * For whom the query sources of the list are visible: everyone (website visitors too), logged-in users, the owner only;
 * with the names of those that not everyone sees.
 *
 * @param {number[]} ids
 * @param {Map<number, {title: string, visibility: string, public: boolean, ownerName: string}>} info querySourceInfo.
 * @returns {string} Empty without sources.
 */
export function visibilityHint(ids, info) {
  const groups = new Map();
  for (const source of ids.map((id) => info.get(id)).filter(Boolean)) {
    const who = source.public ? $HR('everyone') : source.visibility === 'hidden' ? source.ownerName || $HR('the owner') : $HR('logged-in users');
    groups.set(who, [...(groups.get(who) || []), source]);
  }
  if (!groups.size) return '';
  const parts = [...groups].map(([who, sources]) => {
    if (sources[0].public) return `${who} (${sources.length})`;
    const names = sources.slice(0, HINT_NAMES).map((source) => source.title).join(', ');
    return `${who} (${sources.length}: ${names}${sources.length > HINT_NAMES ? ', ...' : ''})`;
  });
  return `${$HR('Query Sources will be visible for:')} ${parts.join('; ')}`;
}

/** The form: name, the slot of the sources, the presentation. */
function workspaceForm(activeTerms) {
  return {
    groups: [
      { id: 'main', children: [
        { name: 'title', type: 'freetext', label: 'Name', req: 'required' }
      ] },
      { id: 'order', slot: 'order', children: [] },
      { id: 'view', children: [
        { name: 'mode', type: 'enum', label: 'Show as', mode: 'radio', max: 1, req: 'recommended',
          terms: [{ id: 'buttons', label: 'Buttons' }, { id: 'list', label: 'List' }, { id: 'select', label: 'Select' },
            { id: WORKSPACE_TREE_MODE, label: 'Tree' }],
          help: 'Folders are shown only in Tree' },
        { name: 'group', type: 'boolean', label: 'Group by user groups', mode: 'checkbox', req: 'recommended',
          help: 'The order applies inside each group', showWhen: { mode: ['buttons', 'list', 'select'] } },
        { name: 'search', type: 'boolean', label: 'Search and filter above the list', mode: 'checkbox', req: 'recommended',
          help: $HR('Shown when there are more than {n} Query Sources').replace('{n}', String(WORKSPACE_SEARCH_MIN)),
          showWhen: { mode: ['buttons', 'list', WORKSPACE_TREE_MODE] } },
        { name: 'active', type: 'enum', label: 'Active on start', mode: 'select', req: 'recommended', emptyLabel: 'None',
          terms: activeTerms, filterThreshold: QUERY_CHOICE_FILTER_THRESHOLD,
          help: 'It runs when the workspace is chosen in Explorer, or when the website page opens' }
      ] }
    ]
  };
}
