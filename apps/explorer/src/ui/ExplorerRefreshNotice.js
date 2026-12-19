/**
 * @file ExplorerRefreshNotice.js
 * @brief Small box in a corner of Explorer: records were added to the current result, or left it, by editing
 *        (plan 42 §3). It is not modal; Refresh loads the result again.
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

import { $HR } from '#shared/ui';
import './ExplorerRefreshNotice.css';

/**
 * @param {{added: number, removed: number}} difference Numbers of records.
 * @returns {string} "2 records added, 1 no longer in the result"; empty when nothing changed.
 */
export function refreshNoticeText({ added = 0, removed = 0 } = {}) {
  const parts = [];
  if (added > 0) parts.push(`${added} ${$HR(added === 1 ? 'record added' : 'records added')}`);
  if (removed > 0) {
    // without the first part the noun is needed
    const text = added > 0 ? 'no longer in the result'
      : (removed === 1 ? 'record is no longer in the result' : 'records are no longer in the result');
    parts.push(`${removed} ${$HR(text)}`);
  }
  return parts.join(', ');
}

/** The box "records added / no longer in the result" with Refresh and a close button. */
export class ExplorerRefreshNotice {
  /**
   * @param {object} options
   * @param {HTMLElement} options.container Explorer's root element.
   * @param {function(): (Promise<*>|void)} options.onRefresh Loads the result again.
   */
  constructor({ container, onRefresh }) {
    this.container = container;
    this.onRefresh = onRefresh;
    this.element = null;
  }

  /**
   * Show the numbers (in the same box when it is open); nothing changed = hide.
   *
   * @param {{added: number, removed: number}} difference Numbers of records.
   * @returns {void}
   */
  show(difference) {
    const text = refreshNoticeText(difference);
    if (!text) {
      this.hide();
      return;
    }
    if (!this.element) this._build();
    this.text.textContent = text;
  }

  /** Remove the box. */
  hide() {
    this.element?.remove();
    this.element = null;
  }

  /** @private */
  _build() {
    const box = document.createElement('div');
    box.className = 'h-explorer-refresh-notice';
    box.setAttribute('role', 'status');
    this.text = document.createElement('span');
    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.className = 'h-btn h-btn-primary h-explorer-refresh-notice-refresh';
    refresh.textContent = $HR('Refresh');
    refresh.addEventListener('click', () => {
      this.hide();
      void this.onRefresh();
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'h-explorer-refresh-notice-close';
    close.title = $HR('Close');
    close.setAttribute('aria-label', close.title);
    close.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
    close.addEventListener('click', () => this.hide());
    box.append(this.text, refresh, close);
    this.container.append(box);
    this.element = box;
  }
}
