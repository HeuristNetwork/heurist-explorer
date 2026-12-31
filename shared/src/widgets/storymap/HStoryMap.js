/**
 * @file HStoryMap.js
 * @brief The story map (plan 27q1 §5, §15): the story of one topic in an HRecordList without header and tools —
 *        Vertical = Extended view, Horizontal = Row, Carousel = Full record view with prev / next, Tabs = Full record
 *        view with a tab per element — the start and end info, the messages, the background map and the current
 *        element on the map. Used by the Explorer tool pane `storymap` and the website element `storymap`; the data
 *        come from StoryMapService, the map from StoryMapBinding (optional).
 *
 *   const story = new HStoryMap().attach(host, { service, binding, settings, sourceQuery, language }).render();
 *   story.setSelection([151]);     // the last selected record; one source record shows its story without a selection
 *
 * The cards are Smarty reports (`/presentation/{id}/execute`), loaded lazily by HRecordList when they come into view. The
 * start / end info is a record of the list (as the first / last element, or a tab) or a card above / below it.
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

import { HBaseWidget } from '../HBaseWidget.js';
import { $HR } from '../../ui/i18n/HResource.js';
import { HRecordList } from '../record-list/HRecordList.js';
import { HValueCombo } from '../picker/HValueCombo.js';
import { SINGLE_STORY_ID, elementFeatures, normalizeStoryMapSettings, storySourceId, storyText } from './storyMapModel.js';
import { effectiveMap } from './storyMapPatterns.js';
import './HStoryMap.css';

/** Layout of the story → HRecordList view mode and navigation. */
const LIST_MODES = Object.freeze({
  list: { viewMode: 'big' },
  horizontal: { viewMode: 'row' },
  carousel: { viewMode: 'full', fullNav: 'buttons' },
  tabs: { viewMode: 'full', fullNav: 'tabs' }
});

/** Record ids of the start and end info in the list. */
const START_ID = -1;
const END_ID = -2;

/** The pause between the items of Play (ms). */
const PLAY_PAUSE = 1000;

/** Settings whose change needs the story to be read again. */
const storyKey = (settings) => JSON.stringify([settings.story, settings.map.places, settings.map.background?.fromTopic === true]);

/** The story map widget. */
export class HStoryMap extends HBaseWidget {
  /**
   * @param {HTMLElement} container
   * @param {object} options
   * @param {import('./storyMapService.js').StoryMapService} options.service Data of the story.
   * @param {import('./storyMapBinding.js').StoryMapBinding|null} [options.binding] The map (none: cards only).
   * @param {object|string} [options.settings] Settings of the Presentation set (normalised here).
   * @param {*} [options.sourceQuery] Query of the source records: with one result its story is shown at once. A single
   *        story (item 20, 2026-12-18): the query of its elements, shown at once.
   * @param {string} [options.title] Name of the story map: `{title}` of a single story.
   * @param {string} [options.language] Language of the cards and texts.
   * @param {(index: number, item: object) => void} [options.onCurrent] The current element changed.
   * @param {() => void} [options.onEmpty] There is no story, or it has no elements (plan 44).
   * @param {(recordId: number, options: {pageIds: number[]}) => Promise<{saved?: boolean}|*>} [options.editRecord] Edit a
   *        story element (the Story map editor of Explorer, plan 27q4 §6): the pen and a double click on its card; `pageIds`
   *        = the elements of the story (Prev / Next of the editor); the story is read again after a save.
   * @param {(recordId: number) => Promise<{removed?: boolean}>} [options.removeElement] Remove a story element (the Story
   *        map editor of Explorer, 2026-12-21): the trash beside the pen; the story is read again after a removal.
   * @param {() => object} [options.createList] The list widget (an HRecordList by default; tests give a stand-in).
   * @param {boolean} [options.toolbar] The bar above the list (the Story map tool of Explorer, 2026-12-10): Play / Stop
   *        (review 9, 2026-12-12), Go to an element at once (no animations of the elements between) and, with
   *        `addElement`, Add story element.
   * @param {{check: (topicId: number) => string, run: (topicId: number) => Promise<{saved?: boolean, recordId?: number}>, notFound?: () => void}} [options.addElement]
   *        Add a story element of the topic: `check` gives the reason why it can not be added now ('' = it can),
   *        `run` opens the record editor; after a save the story is read again and the new element is the current one
   *        (`notFound`: the query of a single story does not find it).
   * @param {{run: (elementId: number, story: object) => Promise<{saved?: boolean, elementId?: number}>}} [options.editPlaces]
   *        Edit places (plan 27q5): the story places editor for the current element (`story`: the story shown, its
   *        elements with their places); after a save the story is read again and that element is current.
   * @param {number} [options.playPause] The pause between the items of Play (ms, default 1000).
   * @returns {HStoryMap}
   */
  attach(container, options = {}) {
    super.attach(container, options);
    this.settings = normalizeStoryMapSettings(options.settings);
    this.selection = [];
    this.sourceIds = [];
    this.story = null;
    this.items = [];
    this.current = -1;
    this._token = 0;
    this._playToken = 0;
    this.playing = false;
    this.list = null;
    return this;
  }

  /**
   * Build the widget: the intro message and the background map; a source query with one result shows its story.
   *
   * @returns {HStoryMap}
   */
  render() {
    this.container.classList.add('h-storymap');
    this.message = element('div', 'h-storymap-message');
    this.header = element('div', 'h-storymap-header');
    this.body = element('div', 'h-storymap-body');
    this.footer = element('div', 'h-storymap-footer');
    this.container.replaceChildren(this.message, this.header, this.body, this.footer);
    if (this.options.toolbar) this.container.prepend(this._renderToolbar());
    this._showMessage('intro');
    this.state = 'rendered';
    void this._start();
    return this;
  }

  /**
   * New settings (the settings form of Explorer). The story is read again only when its rule, order, limit or places
   * changed; otherwise the shown story is laid out again.
   *
   * @param {object|string} settings
   * @param {object} [options]
   * @param {*} [options.sourceQuery] Query of the source records.
   * @param {string} [options.title] Name of the story map.
   * @param {boolean} [options.reload] Read the story again in any case.
   * @returns {Promise<void>}
   */
  async setSettings(settings, { sourceQuery = this.options.sourceQuery, title = this.options.title, reload = false } = {}) {
    const previous = this.settings;
    this.settings = normalizeStoryMapSettings(settings);
    const sourceChanged = JSON.stringify(sourceQuery ?? null) !== JSON.stringify(this.options.sourceQuery ?? null);
    this.options = { ...this.options, settings, sourceQuery, title };
    if (this._single() && this.story) this.story.source.title = title || '';
    if (this.options.binding) this.options.binding.map = this.settings.map;
    if (sourceChanged) this.sourceIds = [];
    if (reload || sourceChanged || storyKey(previous) !== storyKey(this.settings)) {
      await this._start();
      return;
    }
    if (JSON.stringify(previous.map.background) !== JSON.stringify(this.settings.map.background)) await this.showBackground();
    if (!this.story) {
      this._showMessage('intro');
      return;
    }
    if (!this.story.elements.length) {
      this._showMessage('empty');
      return;
    }
    // the same item stays current (start / end may move out of the list)
    const before = this.items[this.current];
    await this._build();
    const same = this.items.findIndex((item) => item.kind === before?.kind && item.element?.id === before?.element?.id);
    await this._showKeptPlaces();
    this._setCurrent(Math.max(0, same), { force: true, scroll: true });
  }

  /**
   * The selection of the page or of Explorer: the story of the last selected record.
   *
   * @param {Array<number|string>} ids
   * @returns {Promise<void>}
   */
  async setSelection(ids) {
    this.selection = Array.isArray(ids) ? [...ids] : [];
    await this._showSource();
  }

  /**
   * Ids of the source result (Explorer: its current result): one record shows its story without a selection.
   *
   * @param {Array<number|string>} ids
   * @returns {Promise<void>}
   */
  async setSourceIds(ids) {
    this.sourceIds = Array.isArray(ids) ? [...ids] : [];
    if (!this.selection.length) await this._showSource();
  }

  /**
   * No story: the selection and the source result are forgotten, the story and its places go, the intro is shown
   * (another story map was opened in Explorer).
   *
   * @returns {Promise<void>}
   */
  async clear() {
    this.selection = [];
    this.sourceIds = [];
    await this.showStory(0);
  }

  /**
   * The story again with fresh cards (after a change of a template or a save of an element); the current element
   * stays current (2026-12-07: not the first one again).
   *
   * @param {{reloadBackground?: boolean}} [options] `reloadBackground`: the map document is read again too (Reload the
   *        story, 2026-12-24).
   * @returns {Promise<void>}
   */
  async refresh({ reloadBackground = false } = {}) {
    this.options.service?.clearCache?.();
    // the map document before the places go into it; the one of the topic when its story is shown (showStory)
    this._reloadBackground = reloadBackground;
    try {
      if (reloadBackground && !this._backgroundByStory()) await this.reloadBackground();
      const id = this.story?.source?.id;
      if (id) await this.showStory(id, { force: true, keepCurrent: true });
      else if (this._single()) await this._showSource({ force: true });
    } finally {
      this._reloadBackground = false;
    }
  }

  /**
   * Show the story of a source record.
   *
   * @param {number} sourceId Record id (a single story: SINGLE_STORY_ID), 0: no story.
   * @param {{force?: boolean, keepCurrent?: boolean}} [options] `force`: also when it is shown already;
   *        `keepCurrent`: the current element (or start / end) stays current when the story still has it, else the first.
   * @returns {Promise<void>}
   */
  async showStory(sourceId, { force = false, keepCurrent = false } = {}) {
    const id = Number(sourceId) || 0;
    if (!force && id && this.story?.source?.id === id) return;
    const keptId = keepCurrent && this.items[this.current] ? this._recordOf(this.items[this.current]).rec_ID : null;
    const token = ++this._token;
    if (!id) {
      await this._clearStory();
      await this.options.binding?.clearStory?.().catch(() => {});
      this._showMessage('intro');
      this.options.onEmpty?.();
      if (this._backgroundByStory()) await this.showBackground();
      return;
    }
    this.container.classList.add('h-storymap-loading');
    let story = null;
    try {
      story = await this.options.service.loadStory(this.settings, id, { query: this.options.sourceQuery, title: this.options.title });
    } catch (error) {
      if (token !== this._token) return;
      this.container.classList.remove('h-storymap-loading');
      await this._clearStory();
      this._showMessage('error', error?.message || String(error));
      return;
    }
    if (token !== this._token || !this.container) return;
    this.container.classList.remove('h-storymap-loading');
    await this._clearStory();
    this.story = story;
    if (this._backgroundByStory()) {
      // before the places: the layers of the story go into the active map document
      await this.showBackground();
      if (token !== this._token) return;
    }
    if (!story.elements.length) {
      await this.options.binding?.clearStory?.().catch(() => {});
      this._showMessage('empty');
      this.options.onEmpty?.();
      return;
    }
    this._showMessage(null);
    await this._build();
    if (token !== this._token) return;
    await this._showKeptPlaces();
    const kept = keptId == null ? -1 : this.items.findIndex((item) => this._recordOf(item).rec_ID === keptId);
    this._setCurrent(Math.max(kept, 0), { force: true, scroll: kept > 0 });
  }

  /**
   * Features of an item for the map: the places of an element; start: none; end: those of the last element (review 9,
   * 2026-12-12: before, start and end played the whole story).
   *
   * @param {object} item `{kind, element?}`.
   * @returns {Array<object>}
   */
  featuresOf(item) {
    if (!this.story) return [];
    if (item?.kind === 'start') return [];
    if (item?.kind === 'end') {
      const last = this.story.elements.at(-1);
      return last ? this.featuresOf({ kind: 'element', element: last }) : [];
    }
    if (item?.kind !== 'element') return [];
    // the element's own pattern (field Animation and Styles, plan 27q4 §10), else the one of the story map
    return elementFeatures(item.element, { connect: effectiveMap(this.settings.map, item.element.map).connect });
  }

  /**
   * Make an item the current one at once (Go to of the toolbar): the list jumps to it, so the elements between do not
   * become current and their animations do not run.
   *
   * @param {number} recordId Element id, or -1 / -2 for the start / end info.
   * @returns {boolean} Whether the story has it.
   */
  goTo(recordId) {
    this.stop();
    const index = this.items.findIndex((item) => this._recordOf(item).rec_ID === Number(recordId));
    if (index < 0) return false;
    this._setCurrent(index, { force: true, scroll: true, instant: true });
    return true;
  }

  /**
   * Play the story (review 9, 2026-12-12): from the next item (the first one again when it is current; from the start
   * after the last one), each with its animation and one second after it; stops after the last item, or when the user
   * presses anywhere on the page (2026-12-21).
   *
   * @returns {Promise<void>} When the play ends or is stopped.
   */
  async play() {
    if (this.playing || !this.items.length) return;
    const token = ++this._playToken;
    this.playing = true;
    this._stopOnPress();
    this._syncToolbar();
    let index = this.current <= 0 ? 0 : this.current + 1;
    if (index >= this.items.length) index = 0;
    try {
      for (; index < this.items.length; index++) {
        await this._setCurrent(index, { force: true, scroll: true });
        if (token !== this._playToken) return;
        await new Promise((resolve) => { this._playTimer = setTimeout(resolve, this.options.playPause ?? PLAY_PAUSE); });
        if (token !== this._playToken) return;
      }
    } finally {
      if (token === this._playToken) this.stop();
    }
  }

  /** Stop the play (the animation of the current item ends as it is). */
  stop() {
    this._playToken = (this._playToken || 0) + 1;
    clearTimeout(this._playTimer);
    this._pressOff?.();
    if (!this.playing) return;
    this.playing = false;
    this._syncToolbar();
  }

  /**
   * @private One press anywhere but on Play / Stop (its own click stops) ends the play; also a press in an iframe (the Map
   * module), seen here only as the focus that goes into it.
   */
  _stopOnPress() {
    this._pressOff?.();
    const onPress = (event) => {
      if (!this.playButton?.contains(event.target)) this.stop();
    };
    const onBlur = () => setTimeout(() => {
      if (this._pressOff === off && document.activeElement?.tagName === 'IFRAME') this.stop();
    }, 0);
    const off = () => {
      document.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('blur', onBlur);
      this._pressOff = null;
    };
    this._pressOff = off;
    document.addEventListener('pointerdown', onPress, true);
    window.addEventListener('blur', onBlur);
  }

  /** @returns {Promise<void>} */
  async destroy() {
    this.stop();
    this._token++;
    await this.navCombo?.destroy?.();
    this.navCombo = null;
    await this.list?.destroy?.();
    this.list = null;
    await this.options.binding?.clear?.().catch(() => {});
    this.container?.replaceChildren();
    this.container?.classList.remove('h-storymap');
    await super.destroy();
  }

  /** @private The background map and, with one source record, its story. */
  async _start() {
    // the map document of the topic comes with its story (showStory)
    if (!this._topicBackground()) await this.showBackground();
    if (!this._single() && !this.sourceIds.length && this.options.sourceQuery != null && this.options.service) {
      this.sourceIds = await this.options.service.queryIds(this.options.sourceQuery, 2).catch(() => []);
    }
    const shown = this.story?.source?.id;
    await this._showSource({ force: Boolean(shown) });
  }

  /** @private @returns {boolean} The background map is the one linked to the story topic (item 19b, 2026-12-18). */
  _topicBackground() {
    return this.settings.map.background?.fromTopic === true;
  }

  /** @private @returns {boolean} The background changes with the story: of the topic, or none (map documents off). */
  _backgroundByStory() {
    return this._topicBackground() || !this.settings.map.background?.mapDocument;
  }

  /**
   * The background map on the map of the story: the map document linked to the story topic (with `fromTopic`), else the
   * one of the settings; a story without one: all map documents are switched off.
   *
   * @returns {Promise<void>}
   */
  async showBackground() {
    const background = this.settings.map.background;
    const own = this._topicBackground() ? this.story?.mapDocument : null;
    // once per Reload the story (refresh)
    const reload = this._reloadBackground === true;
    this._reloadBackground = false;
    await this.options.binding?.showBackground?.(own ? { ...background, mapDocument: own } : background, { story: Boolean(this.story), reload })
      .catch((error) => console.warn('Story map: background', error));
  }

  /**
   * The background map read again (Reload the story, 2026-12-24): a changed map document (layers, symbology) is shown.
   *
   * @returns {Promise<void>}
   */
  reloadBackground() {
    this._reloadBackground = true;
    return this.showBackground();
  }

  /** @private @returns {boolean} A single story: no topic, the elements are found by the query of the story map. */
  _single() {
    return this.settings.story.single === true;
  }

  /** @private The single story; else the story of the last selected record, or of the only source record. */
  async _showSource({ force = false } = {}) {
    if (this._single()) {
      const query = this.options.sourceQuery;
      await this.showStory(query == null || query === '' ? 0 : SINGLE_STORY_ID, { force });
      return;
    }
    await this.showStory(storySourceId(this.selection, this.sourceIds), { force });
  }

  /**
   * @private The places kept on the map (map.keep): every element, each with the symbology of its own map settings
   * (27q4 §15: the elements before the current one look as they did when current).
   */
  async _showKeptPlaces() {
    const byId = new Map((this.story?.elements || []).map((item) => [Number(item.id), item]));
    const symbologyOf = (storyId) => {
      const item = byId.get(Number(storyId));
      return item ? effectiveMap(this.settings.map, item.map).symbology : null;
    };
    await this.options.binding?.showStory?.(this._allFeatures(), { symbologyOf })
      .catch((error) => console.warn('Story map: places', error));
  }

  /** @private Places of every element. */
  _allFeatures() {
    return (this.story?.elements || []).flatMap((item) => this.featuresOf({ kind: 'element', element: item }));
  }

  /** @private The message `intro`, `empty`, `error` (with a text), or none. */
  _showMessage(kind, detail = '') {
    if (!this.message) return;
    // a single story has no topic to choose: no introduction
    if (kind === 'intro' && this._single()) kind = null;
    const language = this.options.language || 'def';
    const texts = this.settings.presentation.messages;
    const defaults = {
      intro: 'Select a record to see its story',
      // the topic by its title (review 4, 2026-11-20)
      empty: 'There are no elements to show for "{title}". They may exist but not be public.',
      error: 'The story can not be shown'
    };
    const title = this.story?.source?.title || (this.story?.source?.id > 0 ? `#${this.story.source.id}` : '');
    let text = '';
    if (kind === 'intro') text = storyText(texts.intro, language) || $HR(defaults.intro);
    else if (kind === 'empty') text = storyText(texts.empty, language, title) || $HR(defaults.empty).replaceAll('{title}', title);
    else if (kind === 'error') text = `${$HR(defaults.error)}${detail ? `: ${detail}` : ''}`;
    this.message.textContent = text;
    this.message.hidden = !text;
    this.message.className = `h-storymap-message${kind ? ` h-storymap-message-${kind}` : ''}`;
    if (kind && this.body) this.body.hidden = true;
  }

  /** @private Remove the story: the list, the start / end cards. */
  async _clearStory() {
    this.stop();
    const list = this.list;
    this.list = null;
    await list?.destroy?.();
    this.story = null;
    this.items = [];
    this.current = -1;
    for (const part of [this.header, this.body, this.footer]) part?.replaceChildren();
    this.container?.classList.remove('h-storymap-highlight', 'h-storymap-veil');
    this._syncToolbar();
  }

  /** @private The toolbar: Go to (HValueCombo of the items of the story) and Add story element. */
  _renderToolbar() {
    this.toolbar = element('div', 'h-presentation-form-switches h-storymap-toolbar');
    // Play / Stop before Go to (review 9, 2026-12-12)
    this.playButton = element('button', 'h-btn h-btn-small h-storymap-play');
    this.playButton.type = 'button';
    this.playButton.addEventListener('click', () => {
      if (this.playing) this.stop();
      else void this.play();
    });
    const host = element('div', 'h-storymap-goto');
    this.toolbar.append(this.playButton, host);
    // the items of the story now (the list of the combo is read again after each build)
    const source = {
      load: async () => {
        const items = this.items.map((item) => ({ value: this._recordOf(item).rec_ID, label: this._itemTitle(item) }));
        return { items, total: items.length, complete: true };
      },
      labelFor: (value) => {
        const item = this.items.find((entry) => this._recordOf(entry).rec_ID === Number(value));
        return item ? this._itemTitle(item) : '';
      }
    };
    this.navCombo = new HValueCombo().attach(host, {
      source,
      emptyLabel: $HR('Go to story element'),
      placeholder: $HR('Go to story element'),
      onChange: (value) => {
        if (value != null) this.goTo(value);
      }
    }).render();
    if (this.options.addElement) {
      this.addButton = element('button', 'h-btn h-btn-small h-storymap-add');
      this.addButton.type = 'button';
      const icon = element('span', 'fa-solid fa-plus');
      icon.setAttribute('aria-hidden', 'true');
      const label = element('span', 'h-i18n');
      label.textContent = $HR('Add story element');
      this.addButton.append(icon, label);
      this.addButton.addEventListener('click', () => void this._addElement());
      this.toolbar.append(this.addButton);
    }
    if (this.options.editPlaces) {
      this.placesButton = element('button', 'h-btn h-btn-small h-storymap-places');
      this.placesButton.type = 'button';
      const icon = element('span', 'fa-solid fa-map-location-dot');
      icon.setAttribute('aria-hidden', 'true');
      const label = element('span', 'h-i18n');
      label.textContent = $HR('Edit places');
      this.placesButton.append(icon, label);
      this.placesButton.addEventListener('click', () => void this._editPlaces());
      this.toolbar.append(this.placesButton);
    }
    this._syncToolbar();
    return this.toolbar;
  }

  /** @private The toolbar after a change of the story or of the current item. */
  _syncToolbar() {
    if (!this.toolbar) return;
    const item = this.items[this.current];
    void this.navCombo?.markStale?.();
    this.navCombo?.setReadOnly(!this.items.length);
    this.navCombo?.setValue(item ? this._recordOf(item).rec_ID : null);
    if (this.playButton) {
      const label = $HR(this.playing ? 'Stop' : 'Play the story');
      this.playButton.disabled = !this.items.length;
      this.playButton.title = label;
      this.playButton.setAttribute('aria-label', label);
      const icon = element('span', `fa-solid ${this.playing ? 'fa-stop' : 'fa-play'}`);
      icon.setAttribute('aria-hidden', 'true');
      this.playButton.replaceChildren(icon);
    }
    if (this.placesButton) {
      const element = this._placesElement();
      this.placesButton.disabled = !element;
      this.placesButton.title = $HR(element ? 'Edit the places of the current story element on the map' : 'Go to a story element first');
    }
    if (this.addButton) {
      const reason = this._addReason();
      this.addButton.disabled = Boolean(reason);
      this.addButton.title = reason || $HR('Add story element');
    }
  }

  /** @private Why a story element can not be added now ('' = it can). */
  _addReason() {
    const topic = Number(this.story?.source?.id) || 0;
    if (!topic && !this._single()) return $HR('Choose a story topic first');
    return this.options.addElement?.check?.(topic) || '';
  }

  /** @private The element whose places Edit places opens: the current one, the last one for the end info. */
  _placesElement() {
    const item = this.items[this.current];
    if (item?.kind === 'element') return item.element;
    return item?.kind === 'end' ? this.story?.elements?.at(-1) || null : null;
  }

  /** @private Edit places (plan 27q5): the story places editor, then the story again with that element current. */
  async _editPlaces() {
    const current = this._placesElement();
    if (!current || !this.story) return;
    this.stop();
    const result = await this.options.editPlaces.run(Number(current.id), this.story);
    if (!result?.saved) return;
    await this.refresh();
    this.goTo(Number(result.elementId) || Number(current.id));
  }

  /** @private Add story element: the record editor, then the story again with the new element current. */
  async _addElement() {
    const topic = Number(this.story?.source?.id) || 0;
    if (!topic || this._addReason()) return;
    const result = await this.options.addElement.run(topic, this.addButton);
    if (!result?.saved) return;
    await this.refresh();
    if (Number(result.recordId) > 0 && !this.goTo(Number(result.recordId)) && this._single()) this.options.addElement.notFound?.();
  }

  /**
   * @private The story in its layout: the list of elements with start / end, cards above / below it.
   * @returns {Promise<void>} When the list shows the records.
   */
  async _build() {
    const { layout, distinct } = this.settings.presentation;
    const { start, end } = this.settings;
    const mode = LIST_MODES[layout] || LIST_MODES.list;
    // start / end as the first / last record of the list (in Tabs: the first / last tab), or above / below the list
    const own = (value) => value === 'inline';
    const outside = (value, place) => value === place;
    this.items = [
      ...(own(start.mode) ? [{ kind: 'start' }] : []),
      ...this.story.elements.map((item) => ({ kind: 'element', element: item })),
      ...(own(end.mode) ? [{ kind: 'end' }] : [])
    ];
    for (const part of [this.header, this.footer]) part.replaceChildren();
    if (outside(start.mode, 'header')) this.header.append(this._infoCard('start'));
    if (outside(end.mode, 'footer')) this.footer.append(this._infoCard('end'));
    // Vertical and Horizontal (review 4, 2026-11-20); Carousel and Tabs show one element
    const scrolled = layout === 'list' || layout === 'horizontal';
    this.container.classList.toggle('h-storymap-highlight', scrolled && distinct === 'highlight');
    this.container.classList.toggle('h-storymap-veil', scrolled && distinct === 'veil');
    this.container.setAttribute('data-h-layout', layout);
    this.body.hidden = false;
    const records = this.items.map((item) => this._recordOf(item));
    const options = {
      ...mode,
      pageLength: 1000,
      fontSize: 12,
      trackCurrent: true,
      // the template is chosen by onRecordContentRequest: any name makes Row load it
      cardTemplate: 'story',
      viewTemplate: 'story',
      emptyResultMessage: '',
      controls: { pageSize: false, search: false, counter: false, pagination: false, viewMode: false, selectionActions: false },
      interaction: { editEnabled: typeof this.options.editRecord === 'function', deleteEnabled: typeof this.options.removeElement === 'function', selectionEnabled: false, persistentSelectionEnabled: false, popupEnabled: false, adminInfoEnabled: false }
    };
    if (this.list) {
      await this.list.applyConfiguration(options);
      await this.list?.setData({ querySource: null, records });
      this._syncToolbar();
      return;
    }
    const host = element('div', 'h-storymap-list');
    this.body.replaceChildren(host);
    this.list = this.options.createList ? this.options.createList() : new HRecordList();
    await this.list.initialize({
      container: host,
      options,
      onRecordContentRequest: (request) => this._content(request),
      // while Play runs the list follows it: the scroll of the list does not choose another item (the most visible
      // card after a scroll may be another one); Stop or Go to end the play
      onCurrentRecordChange: (id, index) => {
        if (!this.playing) void this._setCurrent(index, { fromList: true });
      },
      // the editor (27q4 §6): a story element, not the start / end cards (ids -1 / -2)
      onEditRecord: (id) => void this._editRecord(id),
      onDeleteRecord: (id) => void this._removeRecord(id)
    });
    await this.list?.setData({ querySource: null, records });
    this._syncToolbar();
  }

  /**
   * @private Edit a story element: the record editor steps through the elements of the story (Prev / Next, without the
   * start and end cards, 2026-12-22); after a save the story is read again with fresh cards.
   */
  async _editRecord(id) {
    if (!(Number(id) > 0) || typeof this.options.editRecord !== 'function') return;
    const pageIds = this.items.map((item) => Number(this._recordOf(item).rec_ID)).filter((value) => value > 0);
    const result = await this.options.editRecord(Number(id), { pageIds });
    if (result?.saved) await this.refresh();
  }

  /**
   * @private Remove a story element; then the story is read again. The current element stays; when it was the removed one,
   * the next one (else the one before) becomes current.
   */
  async _removeRecord(id) {
    const recordId = Number(id);
    if (!(recordId > 0) || typeof this.options.removeElement !== 'function') return;
    this.stop();
    const result = await this.options.removeElement(recordId);
    if (!result?.removed) return;
    const index = this.items.findIndex((item) => this._recordOf(item).rec_ID === recordId);
    const near = index >= 0 && index === this.current ? this.items[index + 1] || this.items[index - 1] : null;
    await this.refresh();
    if (near) this.goTo(this._recordOf(near).rec_ID);
  }

  /** @private A record of the list: the element as found, the start (the topic) or the end. */
  _recordOf(item) {
    if (item.kind === 'element') {
      const record = item.element.record || {};
      return { ...record, rec_ID: item.element.id, rec_Title: item.element.title || record.rec_Title || `#${item.element.id}` };
    }
    return { rec_ID: item.kind === 'start' ? START_ID : END_ID, rec_Title: this._itemTitle(item), rec_RecTypeID: 0 };
  }

  /** @private Title of an item: the element, the topic (start) or End. */
  _itemTitle(item) {
    if (item.kind === 'element') return item.element.title || `#${item.element.id}`;
    if (item.kind === 'start') return this.story?.source?.title || $HR('Overview');
    return $HR('End');
  }

  /**
   * @private The content of records of the list (HRecordList `onRecordContentRequest`): the element template on each
   * element, the start / end info on the topic. A record without content keeps the title of HRecordList.
   */
  async _content({ records }) {
    const result = new Map();
    await Promise.all((records || []).map(async (record) => {
      const id = Number(record.rec_ID);
      const html = id === START_ID ? await this._infoHtml('start') : (id === END_ID ? await this._infoHtml('end') : await this._elementHtml(id));
      if (html) result.set(id, html);
    }));
    return result;
  }

  /** @private The card of one element (its template), '' without a template. */
  async _elementHtml(id) {
    const template = this.settings.element.template;
    if (!template) return '';
    return this.options.service.renderCard(template, id, this.options.language || '');
  }

  /** @private The start / end info: its template on the topic, or its text (`{title}` = the topic). */
  async _infoHtml(kind) {
    const part = this.settings[kind];
    const language = this.options.language || '';
    if (part.template) return this.options.service.renderCard(part.template, this.story?.source?.id, language);
    const text = storyText(part.text, language || 'def', this.story?.source?.title || '');
    if (!text) return '';
    const body = element('div', 'h-storymap-card-text');
    body.textContent = text;
    return body;
  }

  /** @private A card above / below the list (start / end info). */
  _infoCard(kind) {
    const card = element('div', `h-storymap-card h-storymap-${kind}`);
    const caption = element('div', 'h-storymap-card-title');
    caption.textContent = this._itemTitle({ kind });
    card.append(caption);
    void this._infoHtml(kind).then((html) => {
      if (!html) return;
      if (typeof html === 'string') card.innerHTML = html;
      else card.replaceChildren(html);
    });
    return card;
  }

  /**
   * @private Make an item the current one: in the list (unless it told us), and on the map. Start (as the first element)
   * shows nothing — no background map, no places; End keeps the state of the last element, without its animation
   * (review 9, 2026-12-12).
   * @returns {Promise<void>} When the animation of the item has run (Play waits for it).
   */
  _setCurrent(index, { fromList = false, force = false, scroll = false, instant = false } = {}) {
    if (index < 0 || index >= this.items.length || (index === this.current && !force)) return Promise.resolve();
    this.current = index;
    const item = this.items[index];
    if (!fromList) {
      const record = this._recordOf(item);
      this.list?.setCurrentRecord?.(record.rec_ID, { scroll, instant });
    }
    this._syncToolbar();
    const binding = this.options.binding;
    const elements = this.story?.elements || [];
    // the element on the map: End = the last element
    const shown = item?.kind === 'element' ? item.element : (item?.kind === 'end' ? elements.at(-1) : null);
    // its own map settings over those of the story map (27q4 §11)
    const map = shown ? effectiveMap(this.settings.map, shown.map) : null;
    void binding?.setStoryVisible?.(item?.kind !== 'start')?.catch?.((error) => console.warn('Story map: background', error));
    // the background map shows the features of the time of the element (plan 41 §4)
    if (this.settings.map?.background?.timeFilter === true && shown) void binding?.setTimeFilter?.(shown.time || null);
    // keep `past` (27q4 §15): the elements before the shown one stay, from the last one that clears the previous
    // places (review 9); start: none
    void binding?.keepUpTo?.(shown ? keptBefore(elements, shown) : [])?.catch?.((error) => console.warn('Story map: kept places', error));
    const options = { ...(map ? { map } : {}), ...(item?.kind === 'end' ? { animation: { preset: 'none' } } : {}) };
    const done = binding?.showElement?.(this.featuresOf(item), options)?.catch?.((error) => console.warn('Story map: element', error));
    this.options.onCurrent?.(index, item);
    return Promise.resolve(done);
  }
}

/**
 * The ids of the elements kept on the map before an element: those before it, from the last one with *Clear previous
 * stories on map* (that one itself: none before it).
 *
 * @param {Array<object>} elements The elements of the story.
 * @param {object} shown The element on the map.
 * @returns {Array<number>}
 */
export function keptBefore(elements, shown) {
  const at = elements.indexOf(shown);
  if (at < 0 || shown.map?.clearPrevious === true) return [];
  let from = 0;
  for (let index = at - 1; index >= 0; index--) {
    if (elements[index].map?.clearPrevious === true) {
      from = index;
      break;
    }
  }
  return elements.slice(from, at).map((item) => Number(item.id));
}

/** A new element with a class. */
function element(tag, className) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}
