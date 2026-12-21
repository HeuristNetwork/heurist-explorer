/**
 * @file workspaceTree.js
 * @brief The folders of a workspace (plan 21b, phase E): its nodes, read and changed without changing the given ones.
 *
 * Stored in `items`: `{kind: 'source', id, title}` or `{folder: 'Name', children: [...]}`. Here each node has a key:
 * `source:12`, or `folder:1` (a running number, not stored).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { cmsFilterItemKey } from '../site/cmsFilterWidget.js';

/**
 * The nodes of stored items (or of nodes again): query sources only, each once; a folder without a name is left out, not
 * its content.
 *
 * @param {Array<object>} items
 * @returns {Array<{key: string, kind?: string, id?: number, title?: string, folder?: string, children?: Array<object>}>}
 */
export function workspaceTree(items) {
  const used = new Set();
  let folders = 0;
  const read = (list) => (Array.isArray(list) ? list : []).flatMap((item) => {
    if (isFolder(item)) {
      const folder = item.folder.trim();
      if (!folder) return read(item.children);
      folders += 1;
      const key = `folder:${folders}`;
      return [{ key, folder, children: read(item.children) }];
    }
    const id = Number(item?.id);
    if (item?.kind !== 'source' || !Number.isInteger(id) || id < 1) return [];
    const key = cmsFilterItemKey('source', id);
    if (used.has(key)) return [];
    used.add(key);
    return [{ key, kind: 'source', id, title: String(item.title || `#${id}`) }];
  });
  return read(items);
}

/**
 * @param {object} node
 * @returns {boolean} Whether a node is a folder.
 */
export function isFolder(node) {
  return typeof node?.folder === 'string';
}

/**
 * The query sources of the nodes in the order shown.
 *
 * @param {Array<object>} nodes
 * @returns {Array<{key: string, kind: string, id: number, title: string}>}
 */
export function treeSources(nodes) {
  return nodes.flatMap((node) => (isFolder(node) ? treeSources(node.children) : [node]));
}

/**
 * The items to store.
 *
 * @param {Array<object>} nodes
 * @param {(node: object) => string} [title] Title of a query source.
 * @returns {Array<object>}
 */
export function storedTree(nodes, title = (node) => node.title) {
  return nodes.map((node) => (isFolder(node)
    ? { folder: node.folder, children: storedTree(node.children, title) }
    : { kind: node.kind, id: node.id, title: title(node) }));
}

/**
 * @param {Array<object>} nodes
 * @param {string|null} key
 * @returns {object|null} The node with a key, at any level.
 */
export function findNode(nodes, key) {
  for (const node of nodes) {
    if (node.key === key) return node;
    const found = isFolder(node) ? findNode(node.children, key) : null;
    if (found) return found;
  }
  return null;
}

/**
 * Nodes with one of them replaced by others (none: removed).
 *
 * @param {Array<object>} nodes
 * @param {string} key
 * @param {(node: object) => Array<object>} change
 * @returns {Array<object>}
 */
export function replaceNode(nodes, key, change) {
  return nodes.flatMap((node) => {
    if (node.key === key) return change(node);
    return isFolder(node) ? [{ ...node, children: replaceNode(node.children, key, change) }] : [node];
  });
}

/**
 * Without a node; the content of a removed folder takes its place.
 *
 * @param {Array<object>} nodes
 * @param {string} key
 * @returns {Array<object>}
 */
export function removeNode(nodes, key) {
  return replaceNode(nodes, key, (node) => node.children || []);
}

/**
 * Whether a node may be moved there: `inside` only a folder, a folder not into itself.
 *
 * @param {Array<object>} nodes
 * @param {string} key The moved one.
 * @param {string} target
 * @param {'before'|'inside'|'after'} position
 * @returns {boolean}
 */
export function canMoveNode(nodes, key, target, position) {
  const node = findNode(nodes, key);
  const place = findNode(nodes, target);
  if (!node || !place || findNode([node], target)) return false;
  return position !== 'inside' || isFolder(place);
}

/**
 * The nodes after a drop; unchanged when it is not allowed.
 *
 * @param {Array<object>} nodes
 * @param {string} key The moved one.
 * @param {string} target The one it was dropped at.
 * @param {'before'|'inside'|'after'} position `inside`: at the end of the folder.
 * @returns {Array<object>}
 */
export function moveNode(nodes, key, target, position) {
  if (!canMoveNode(nodes, key, target, position)) return nodes;
  const node = findNode(nodes, key);
  return replaceNode(replaceNode(nodes, key, () => []), target, (place) => {
    if (position === 'inside') return [{ ...place, children: [...place.children, node] }];
    return position === 'before' ? [node, place] : [place, node];
  });
}

/**
 * Nodes added at the end of a folder, or of the list.
 *
 * @param {Array<object>} nodes
 * @param {Array<object>} added
 * @param {string|null} [folder] Key of the folder.
 * @returns {Array<object>}
 */
export function addNodes(nodes, added, folder = null) {
  if (!isFolder(findNode(nodes, folder))) return [...nodes, ...added];
  return replaceNode(nodes, folder, (node) => [{ ...node, children: [...node.children, ...added] }]);
}

/**
 * Nodes added before a node, or at the top of the list.
 *
 * @param {Array<object>} nodes
 * @param {Array<object>} added
 * @param {string|null} [before] Key of the node.
 * @returns {Array<object>}
 */
export function insertNodes(nodes, added, before = null) {
  if (!findNode(nodes, before)) return [...added, ...nodes];
  return replaceNode(nodes, before, (node) => [...added, node]);
}

/**
 * @param {Array<object>} nodes
 * @returns {string} A key for a new folder.
 */
export function newFolderKey(nodes) {
  let number = 1;
  while (findNode(nodes, `folder:${number}`)) number += 1;
  return `folder:${number}`;
}
