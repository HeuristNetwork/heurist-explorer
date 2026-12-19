/**
 * @file slotVisibility.js
 * @brief Whether the slot of a module is on screen, and when it is shown again: a hidden module does no work.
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

/**
 * Watch the slot of a module (pane tabs, collapsed and maximized panes, compact mode).
 *
 * @param {HTMLElement|null} slot Module slot.
 * @param {function(): void} onChange Called when its size changed, also when it is shown again.
 * @returns {{shown: function(): boolean, disconnect: function(): void}} `shown`: always true without a ResizeObserver
 *          (tests, old browsers).
 */
export function watchSlot(slot, onChange) {
  if (!slot || typeof globalThis.ResizeObserver !== 'function') return { shown: () => true, disconnect: () => {} };
  const observer = new globalThis.ResizeObserver(() => onChange());
  observer.observe(slot);
  return {
    shown: () => Boolean(slot.isConnected) && slot.getClientRects().length > 0
      // a collapsed pane keeps the boxes of its content (HCardinalLayout.css)
      && !slot.closest?.('.h-cardinal-region.is-collapsed'),
    disconnect: () => observer.disconnect()
  };
}
