/**
 * @file TimelineToolbar.js
 * @brief Provides the toolbar UI for the timeline viewport and navigation commands.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-timeline
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { $HR } from '#shared/ui';
import { showTimelineMessage } from './timelineMessages.js';
import { timelineRangeText } from './timelineDates.js';

/**
 * Provides the floating toolbar used to control the display and viewport of the timeline.
 */
export class TimelineToolbar {
  /**
   * Constructs a toolbar wrapper for the supplied public API.
   *
   * @param {{ api: object, settings: object, language?: string, strictCentury?: Function }} options - API handle,
   *        settings object, language of the dates (3 letters), whether centuries are strict now.
   */
  constructor({ api, settings, language = "eng", strictCentury = () => false }) {
    this.api = api;
    this.settings = settings;
    this.language = language;
    this.strictCentury = strictCentury;
    this.range = null;
    this.element = null;
  }

  /**
   * Mounts the toolbar into the DOM before the timeline container.
   *
   * @param {HTMLElement} container - The main timeline container.
   */
  mount(container) {
    if (this.settings.showToolbar === false) return;

    const bar = document.createElement("div");
    bar.className = "heurist-timeline-toolbar h-widget h-toolbar";

    const buttons = [
      ["fa-plus", "Zoom in", () => this.api.zoomIn()],
      ["fa-minus", "Zoom out", () => this.api.zoomOut()],
      ["fa-expand", "Zoom to all", () => this.api.zoomToAll()],
      ["fa-crosshairs", "Zoom to selection", () => this.api.zoomToSelection()],
      ["fa-chevron-left", "Move to start", () => this.api.moveToStart()],
      ["fa-chevron-right", "Move to end", () => this.api.moveToEnd()],
      ["fa-tag", "Label options", () => this._cycleLabelMode()],
      ["fa-grip-lines-vertical", "Central date", () => this._syncDateMode(this.api.toggleDateMode())],
    ];

    for (const [icon, title, handler] of buttons) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "heurist-icon-button";
      button.title = $HR(title);
      button.setAttribute("aria-label", $HR(title));
      button.innerHTML = `<i class="fa-solid ${icon}"></i>`;
      button.addEventListener("click", () => {
        Promise.resolve().then(handler).catch(error => showTimelineMessage(error, { error: true }));
      });
      bar.append(button);
      if (icon === "fa-grip-lines-vertical") this.dateButton = button;
      if (icon === "fa-tag") this.labelButton = button;
    }

    // one button with the icon and the date (plan 44; 2027-01-02)
    this.dateButton.classList.add("htl-date-box");
    this.dateLabel = document.createElement("span");
    this.dateLabel.className = "htl-date";
    this.dateIcon = document.createElement("i");
    this.dateButton.replaceChildren(this.dateIcon, this.dateLabel);

    this._syncLabelButton(this.settings.labelMode || "full");
    this._syncDateMode(this.settings.dateMode);
    container.before(bar);
    this.element = bar;
    this.optionsHandler = event => {
      this._syncLabelButton(event.detail.labelMode);
      this._syncDateMode(event.detail.dateMode);
    };
    this.rangeHandler = event => this._showRange(event.detail);
    this.readyHandler = () => this._showRange(this.api.getRange());
    this.api.addEventListener("heurist-timeline-options-changed", this.optionsHandler);
    this.api.addEventListener("heurist-timeline-range-moving", this.rangeHandler);
    this.api.addEventListener("heurist-timeline-ready", this.readyHandler);
  }

  /**
   * Opens the timeline configuration form (plan 29).
   *
   * @private
   */
  _openOptions() {
    void this.api.openPreferencesDialog();
  }

  /**
   * Cycles the label display mode (full -> truncated -> hidden) and refreshes
   * the button hint.
   *
   * @private
   */
  _cycleLabelMode() {
    this._syncLabelButton(this.api.cycleLabelMode());
  }

  /**
   * Updates the label button tooltip to describe the current mode and the next
   * click.
   *
   * @private
   * @param {string} mode - The active label mode.
   */
  _syncLabelButton(mode) {
    const hints = {
      full: "Labels: full length — click to truncate",
      truncate: "Labels: truncated — click to hide",
      hidden: "Labels: hidden — click to show full length",
    };
    if (this.labelButton) this.labelButton.title = $HR(hints[mode] || "Label options");
  }

  /**
   * Updates the icon and tooltip of the date button for the mode, and the date in it.
   *
   * @private
   * @param {string} mode - `center` (central date) or `range` (current range).
   */
  _syncDateMode(mode) {
    this.dateMode = mode === "range" ? "range" : "center";
    const range = this.dateMode === "range";
    this.dateHint = $HR(range ? "Current range — click to show the central date" : "Central date — click to show the current range");
    this.dateIcon.className = `fa-solid ${range ? "fa-arrows-left-right-to-line" : "fa-grip-lines-vertical"}`;
    this._showRange(this.range);
  }

  /**
   * Shows the central date or the dates of the visible range, as exact as the zoom.
   *
   * @private
   * @param {{start: Date|string, end: Date|string}|null} range - Visible range.
   */
  _showRange(range) {
    this.range = range;
    const text = timelineRangeText(range, this.dateMode, this.language, this.strictCentury());
    this.dateLabel.textContent = text;
    // the whole date (it can be cut on a narrow toolbar), then what a click does
    const title = [text, this.dateHint].filter(Boolean).join("\n");
    this.dateButton.title = title;
    this.dateButton.setAttribute("aria-label", title);
  }

  /**
   * Removes the toolbar from the DOM.
   */
  destroy() {
    if (this.optionsHandler) this.api.removeEventListener("heurist-timeline-options-changed", this.optionsHandler);
    if (this.rangeHandler) this.api.removeEventListener("heurist-timeline-range-moving", this.rangeHandler);
    if (this.readyHandler) this.api.removeEventListener("heurist-timeline-ready", this.readyHandler);
    this.element?.remove();
    this.element = null;
  }
}
