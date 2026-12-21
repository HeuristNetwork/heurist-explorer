/**
 * @file WorkspaceTreeEditor.js
 * @brief The query sources of a workspace in their order and folders (plan 21b, phase E): drag and drop, rename and take
 *        off the list. It has no buttons of its own and saves nothing: the owner calls its methods and gets `onChange`.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-explorer
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { $HR } from '#shared/ui';
import { cmsFilterItemKey } from '#shared/site/cmsFilterWidget.js';
import { addNodes, canMoveNode, findNode, insertNodes, isFolder, moveNode, newFolderKey, removeNode, replaceNode, treeSources } from '#shared/data/workspaceTree.js';
import { openEditFormDialog } from '#shared/widgets/edit-form/editFormDialog.js';
import { HBaseWidget } from '#shared/widgets/HBaseWidget.js';
import { HTree } from '#shared/widgets/tree/HTree.js';
import './WorkspaceTreeEditor.css';

/** Editor of the nodes of a workspace. */
export class WorkspaceTreeEditor extends HBaseWidget {
  /**
   * @param {HTMLElement} container Host of the list.
   * @param {object} options
   * @param {Array<object>} options.nodes The nodes (workspaceTree.js).
   * @param {(node: object) => string} options.label Caption of a query source.
   * @param {(sources: Array<object>) => Promise<void>|void} [options.onChange] The query sources of the list are others now;
   *        it is drawn again after it.
   * @param {() => Promise<void>|void} [options.onFolder] A folder was added.
   * @returns {WorkspaceTreeEditor}
   */
  attach(container, options = {}) {
    super.attach(container, options);
    this.nodes = options.nodes || [];
    return this;
  }

  /** @returns {WorkspaceTreeEditor} */
  render() {
    const folderBefore = { action: 'folder', icon: 'fa-plus', title: $HR('Add a new folder before this item'), lead: true };
    this.tree = new HTree().attach(this.container, {
      items: this._items(this.nodes),
      emptyText: $HR('No query sources'),
      collapsible: (item) => item.isFolder === true,
      tools: (item) => [folderBefore, ...(item.isFolder ? [
        { action: 'rename', icon: 'fa-pen', title: $HR('Rename folder') },
        { action: 'remove', icon: 'fa-xmark', title: $HR('Remove the folder; its Query Sources stay in the list') }
      ] : [{ action: 'remove', icon: 'fa-xmark', title: $HR('Remove from the list') }])],
      canDrop: (key, target, position) => canMoveNode(this.nodes, key, target, position),
      onDrop: (key, target, position) => {
        this.nodes = moveNode(this.nodes, key, target, position);
        this._draw();
        this.tree.expandTo(key);
      },
      onActivate: (key) => void this.renameFolder(key),
      onTool: (action, key) => {
        if (action === 'folder') void this.addFolder(key);
        else if (action === 'rename') void this.renameFolder(key);
        else void this.setNodes(removeNode(this.nodes, key));
      }
    });
    this.tree.render();
    this.state = 'rendered';
    return this;
  }

  /** @returns {Array<{key: string, id: number, title: string}>} The query sources in their order. */
  sources() {
    return treeSources(this.nodes);
  }

  /**
   * Other nodes: first `onChange`, then they are drawn.
   *
   * @param {Array<object>} nodes
   * @returns {Promise<void>}
   */
  async setNodes(nodes) {
    this.nodes = nodes;
    await this.options.onChange?.(this.sources());
    this._draw();
  }

  /**
   * Add query sources that are not in the list yet, at the end of the selected folder or of the list. Without new ones the
   * names are still read again: a source can be renamed in the record manager.
   *
   * @param {number[]} ids
   * @returns {Promise<void>}
   */
  async addSources(ids) {
    const added = [...new Set(ids.map(Number))]
      .map((id) => ({ key: cmsFilterItemKey('source', id), kind: 'source', id, title: `#${id}` }))
      .filter((node) => !findNode(this.nodes, node.key));
    await this.setNodes(addNodes(this.nodes, added, this.tree.selectedId));
    if (added.length) this.tree?.expandTo(added[0].key);
  }

  /**
   * Ask for the name of a new folder and add it before an item, or at the top of the list; it is selected then.
   *
   * @param {string|null} [before] Key of the item; default: the selected one.
   * @returns {Promise<boolean>} False when cancelled.
   */
  async addFolder(before = this.tree?.selectedId ?? null) {
    const folder = await this._askName('Add folder');
    if (!folder || !this.tree) return false;
    const key = newFolderKey(this.nodes);
    this.nodes = insertNodes(this.nodes, [{ key, folder, children: [] }], before);
    this._draw();
    this.tree.expandTo(key);
    this.tree.select(key);
    await this.options.onFolder?.();
    return true;
  }

  /**
   * Ask for another name of a folder; nothing for a query source.
   *
   * @param {string} key
   * @returns {Promise<void>}
   */
  async renameFolder(key) {
    const node = findNode(this.nodes, key);
    if (!isFolder(node)) return;
    const folder = await this._askName('Rename folder', node.folder);
    if (!folder) return;
    this.nodes = replaceNode(this.nodes, key, (item) => [{ ...item, folder }]);
    this._draw();
  }

  /** @inheritdoc */
  async destroy() {
    await this.tree?.destroy();
    this.tree = null;
    await super.destroy();
  }

  /** @private Nothing after destroy (the dialog was closed meanwhile). */
  _draw() {
    this.tree?.setItems(this._items(this.nodes));
  }

  /** @private Items of HTree. */
  _items(nodes) {
    return nodes.map((node) => (isFolder(node)
      ? { id: node.key, label: node.folder, icon: 'fa-folder', bold: true, isFolder: true, children: this._items(node.children) }
      : { id: node.key, label: this.options.label(node), icon: 'fa-grip-vertical' }));
  }

  /** @private @returns {Promise<string>} The name; empty when cancelled. */
  async _askName(title, name = '') {
    const values = await openEditFormDialog({
      title,
      className: 'h-workspace-folder-dialog',
      form: { groups: [{ id: 'main', children: [{ name: 'name', type: 'freetext', label: 'Name', req: 'required' }] }] },
      values: { name }
    });
    return String(values?.name || '').trim();
  }
}
