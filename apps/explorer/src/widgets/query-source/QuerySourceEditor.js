/**
 * @file QuerySourceEditor.js
 * @brief Explorer Query Source authoring widget. Edits a draft DataSource only;
 *        persistence/workspace operations are owned by DataSourceActions.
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

import { HBaseWidget } from '#shared/widgets/HBaseWidget.js';
import { $HR, HMsg } from '#shared/ui';
import { HFilterInlineHelper } from '../filter-builder/HFilterInlineHelper.js';
import queryVocabulary from '../../utils/queryVocabulary.json' with { type: 'json' };
import { queryDescribe } from '../../utils/queryDescribe.js';
import { HFieldSetEditor } from './helpers/HFieldSetEditor.js';
import { HGeoFieldSelector } from './helpers/HGeoFieldSelector.js';
import { describeNetwork } from '#shared/widgets/storymap/storyMapStyles.js';
import { HTimeFieldSelector } from './helpers/HTimeFieldSelector.js';
import { HRuleBuilder } from './helpers/HRuleBuilder.js';
import { inferRecordTypeId, fieldCodeLabel } from './helpers/fieldPathUtils.js';
import { showHelperDialog } from './helpers/showHelperDialog.js';
import { defaultSourceFields } from '#shared/data/defaultSourceFields.js';
import { hasQueryParameters } from '#shared/data/queryParameters.js';
import './QuerySourceEditor.css';

/** Explorer Query Source authoring widget. Edits a draft DataSource only. */
export class QuerySourceEditor extends HBaseWidget {
  /**
   * @param {object} options Widget configuration.
   * @param {object} options.dbdefs Database definitions used to resolve and label fields (required).
   * @param {string} [options.lang] Vocabulary/description language code.
   * @param {Function} [options.openFilterBuilder] Opens the Filter Builder with the current query, resolving to a new query or null.
   * @param {Function} [options.editRules] Opens the host Rule Builder for expansion rules.
   * @param {Function} [options.editSymbology] Symbology editor (the network of the geographic fields): `(value, options) → Promise`.
   * @param {() => object|null} [options.sourceDefaults] Default geographic and time fields of the configuration (plan 43).
   * @param {Function} [options.describeRules] Resolves expansion rules to human-readable summaries.
   * @param {Function} [options.onExecute] Called with the draft DataSource when the user runs the query.
   * @param {Function} [options.onApply] Called with the draft DataSource when presentation settings change
   *        (on Apply of the rules, geographic, time or column field dialog), so modules show them at once.
   * @param {Function} [options.onDirtyChange] Called with (dirty, draft) whenever the dirty state changes.
   * @param {'vertical'|'horizontal'} [options.orientation='vertical'] Layout: west pane (vertical) or north pane (horizontal).
   * @param {boolean} [options.expanded=false] Whether the presentation settings (More) are shown at start.
   * @param {Function} [options.onExpandedChange] Called with the new More state when the user toggles it.
   * @param {Function} [options.onLayoutChange] Called with `'vertical'` or `'horizontal'` when the user picks a
   *        layout with the Layout button; without it the editor only changes its own orientation.
   * @param {Function} [options.canChangeLayout] `() → boolean`: whether the Layout button is offered
   *        (not in compact mode, which is always vertical).
   * @param {Function} [options.onHelp] Opens the query language help; the Help button is hidden without it.
   * @param {boolean} [options.simplified=false] Simplified interface: no Builder, Save, Add, p0, p5 or
   *        sentence (p3); instead p6 with Filter builder, Save filter for re-use and Filter help.
   * @param {Function} [options.onSaveFilterForReuse] Called with the query text (Save filter for re-use).
   * @param {Function} [options.canSaveFilterForReuse] `() → boolean`: whether that button is offered.
   * @param {Function} [options.openSearchBuilder] p6 Filter builder: the legacy search builder, called with
   *        the query text, resolves the new query text or null (without it p6 opens our Filter Builder).
   * @param {Function} [options.onFacetBuilder] p6 Facet builder: opens the legacy faceted search wizard.
   * @param {Function} [options.canFacetBuilder] `() → boolean`: whether Facet builder is offered.
   * @param {boolean} [options.advanced=false] Offer the inline presentation settings (p4) and their More/Less button.
   *        Off since 2026-12-14: the Query Source is edited in the Quick editor (Save / Update); the code is kept.
   */
  constructor({ dbdefs, lang = 'eng', openFilterBuilder, editRules, describeRules, onExecute, onApply, onDirtyChange,
    orientation = 'vertical', expanded = false, onExpandedChange, onLayoutChange, canChangeLayout, onHelp,
    simplified = false, onSaveFilterForReuse = null, canSaveFilterForReuse = null,
    openSearchBuilder = null, onFacetBuilder = null, canFacetBuilder = null, advanced = false, editSymbology = null,
    sourceDefaults = null } = {}) {
    super();
    if (!dbdefs) throw new TypeError('QuerySourceEditor requires dbdefs');
    this.dbdefs = dbdefs;
    this.lang = lang;
    this.openFilterBuilder = openFilterBuilder;
    this.editRules = editRules;
    this.editSymbology = editSymbology;
    this.sourceDefaults = sourceDefaults;
    this.describeRules = describeRules;
    this.onExecute = onExecute;
    this.onApply = onApply;
    this.onDirtyChange = onDirtyChange;
    this.dataSource = null;
    this.draft = null;
    this._dirty = false;
    this._baseline = null;
    this.orientation = orientation === 'horizontal' ? 'horizontal' : 'vertical';
    this._expanded = expanded === true;
    this._advancedEnabled = advanced === true;
    this.onExpandedChange = onExpandedChange;
    this.onLayoutChange = onLayoutChange;
    this.canChangeLayout = canChangeLayout;
    this.onHelp = onHelp;
    this._simplified = simplified === true;
    this.onSaveFilterForReuse = onSaveFilterForReuse;
    this.canSaveFilterForReuse = canSaveFilterForReuse;
    this.openSearchBuilder = openSearchBuilder;
    this.onFacetBuilder = onFacetBuilder;
    this.canFacetBuilder = canFacetBuilder;
    /** Host for the Save/Add buttons (DataSourceActions inline mode), laid out beside Filter and Builder. */
    this.actionsSlot = null;
    this.inlineHelper = null;
    this._syncingDraft = false;
    this._acceptedQuery = null;
    this._acceptedRecordTypeId = null;
    this._acceptedFilterForm = null;
  }

  /**
   * @param {HTMLElement} container Element to render into.
   * @param {object} [options] Forwarded to HBaseWidget#attach.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  attach(container, options = {}) { super.attach(container, options); return this; }

  /** @returns {QuerySourceEditor} this, for chaining. */
  render() {
    if (!this.container) throw new Error('QuerySourceEditor must be attached before render');
    this.container.className = 'h-qse';
    this.container.replaceChildren();
    this._applyOrientation();

    // panes: p1 query, p2 main actions, p4 presentation settings (More), p5 small tools;
    // p3 the query sentence. CSS arranges them per orientation (see the stylesheet).
    const body = div('h-qse-body');
    const row = div('h-qse-row1');
    const p1 = div('h-qse-p1');
    this._query = document.createElement('textarea');
    this._query.className = 'h-input h-qse-query';
    this._query.rows = 3;
    this._query.setAttribute('aria-label', $HR('Query'));
    this._query.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        void this.execute();
      }
    });
    this._query.addEventListener('input', () => {
      if (!this.draft) return;
      this.draft.request.q = this._query.value;
      this._markDirty();
      this._renderSummary();
      this._updateControlState();
    });
    this._query.addEventListener('change', () => {
      if (!this.draft) return;
      this.draft.request.q = parseQueryText(this._query.value);
      void this._ensureRecordTypeConsistency();
    });
    // p0: Clear, Help and Show sentence, always a column left of the query
    const p0 = div('h-qse-p0');
    const clear = iconButton('fa-eraser', $HR('Clear the query and detach from Query Source, clearing its title and presentation settings'), () => this.clearSettings(), 'h-qse-clear');
    const help = iconButton('fa-circle-question', $HR('Query language help'), () => this.onHelp?.(), 'h-qse-help');
    help.hidden = typeof this.onHelp !== 'function';
    // the query sentence is hidden by default: glasses (third in p0) show it, × hides it
    this._sentenceShow = iconButton('fa-glasses', $HR('Show the query as a sentence'), () => this._setSentenceShown(true), 'h-qse-sentence-show');
    p0.append(clear, help, this._sentenceShow);
    p1.append(p0, this._query);

    const p2 = div('h-qse-p2');
    this._run = button('', $HR('Filter'), () => void this._runClicked(), 'h-btn h-btn-primary h-qse-run');
    this._run.innerHTML = iconCaption('fa-filter', $HR('Filter'));
    const builder = button('', $HR('Open the Filter Builder'), () => void this._openBuilder(), 'h-btn h-qse-builder');
    builder.innerHTML = iconCaption('fa-sliders', $HR('Builder'));
    this._builder = builder;
    this.actionsSlot = div('h-qse-actions');
    // read-only name of the Query Source the editor is attached to (2026-12-14): above the
    // query (vertical) or above the buttons (horizontal), hidden when detached
    this._sourceTitle = div('h-qse-source-title');
    this._sourceTitle.hidden = true;
    p2.append(this._run, builder, this.actionsSlot);

    this._advanced = div('h-qse-advanced');
    this._advanced.hidden = !this._showsAdvanced();
    this._advanced.append(
      this._configRow('Expansion rules', 'rules', 'fa-hexagon-nodes', () => void this.openRuleBuilder(), 'Rules used by Graph to expand the result through linked records.'),
      this._configRow('Geographic fields', 'geo', 'fa-map-location-dot', () => void this.openGeoFieldSelector(), 'Fields used by Map to obtain geometry, including linked geographic fields.'),
      this._configRow('Time fields', 'time', 'fa-clock', () => void this.openTimeFieldSelector(), 'Date and year fields used by Timeline.'),
      this._configRow('Column fields', 'fields', 'fa-table', () => void this.openFieldSetEditor(), 'Columns and formatting used by the Data table presentation.')
    );
    const titleRow = div('h-qse-title-row');
    const titleLabel = document.createElement('span'); titleLabel.className = 'h-qse-title-label'; titleLabel.textContent = $HR('Title');
    this._title = document.createElement('input'); this._title.className = 'h-input h-qse-title'; this._title.type = 'text';
    this._title.placeholder = $HR('Title');
    this._title.setAttribute('aria-label', $HR('Title'));
    this._title.addEventListener('input', () => { if (this.draft) { this.draft.title = this._title.value; this._markDirty(); } });
    titleRow.append(titleLabel, this._title);
    this._advanced.append(titleRow);

    // p5: Vertical/Horizontal switch and More/Less (2026-10-06: two buttons, no menu)
    const p5 = div('h-qse-p5');
    this._layoutButton = iconButton('fa-ellipsis-vertical', '', () => this._switchLayout(), 'h-qse-layout');
    this._advancedButton = iconButton('fa-angles-down', '', () => {
      this.setExpanded(!this._expanded);
      this.onExpandedChange?.(this._expanded);
    }, 'h-qse-toggle-advanced');
    this._advancedButton.hidden = !this._advancedEnabled;
    p5.append(this._advancedButton, this._layoutButton);

    const p3 = div('h-qse-p3');
    this._sentenceHide = iconButton('fa-circle-xmark', $HR('Hide the query sentence'), () => this._setSentenceShown(false), 'h-qse-sentence-hide');
    // p6 (simplified interface): in place of the sentence (p3), small buttons with captions
    const p6 = div('h-qse-p6');
    this._saveForReuse = iconButton('fa-floppy-disk', $HR('Save filter for re-use'), () => {
      this._commitQueryInput();
      this.onSaveFilterForReuse?.(queryText(this.draft?.request?.q));
    }, 'h-qse-save-filter');
    // Filter builder: the legacy search builder (searchBuilder.js) when the host has it;
    // Facet builder: the legacy faceted search wizard (2026-10-15)
    this._facetBuilder = iconButton('fa-sliders', $HR('Facet builder'), () => void this.onFacetBuilder?.(), 'h-qse-p6-facets');
    p6.append(
      captionedIcon(iconButton('fa-filter', $HR('Filter builder'), () => void this._openP6Builder(), 'h-qse-p6-builder'), $HR('Filter builder')),
      captionedIcon(this._facetBuilder, $HR('Facet builder')),
      captionedIcon(this._saveForReuse, $HR('Save filter for re-use')),
      captionedIcon(iconButton('fa-circle-question', $HR('Filter help'), () => this.onHelp?.(), 'h-qse-p6-help'), $HR('Filter help'))
    );
    row.append(p1, p2, this._advanced, p5);
    body.append(row, p3, p6);
    this.container.append(body);
    Object.assign(this, { _row: row, _p1: p1, _p2: p2, _p5: p5, _p6: p6 });
    this._placeSourceTitle();
    this._applySimplified();
    this._syncLayoutButtons();
    if (typeof ResizeObserver === 'function') {
      this._fitObserver = new ResizeObserver(() => this._fitHorizontal());
      this._fitObserver.observe(row);
    }
    // Save/Add (DataSourceActions) may be hidden later, e.g. for a guest
    if (typeof MutationObserver === 'function') {
      this._fitMutations = new MutationObserver(() => this._fitHorizontal());
      this._fitMutations.observe(p2, { subtree: true, childList: true, attributeFilter: ['hidden'] });
    }
    this.inlineHelper = new HFilterInlineHelper({
      vocabulary: queryVocabulary,
      lang: this.lang,
      dbdefs: this.dbdefs,
      onOpenBuilder: () => void this._openBuilder(),
      onChange: () => {
        if (this._syncingDraft) return;
        if (this.draft) {
          this.draft.request.q = parseQueryText(this._query.value);
          this._markDirty();
          this._renderSummary();
          this._updateControlState();
        }
      }
    });
    this.inlineHelper.attach(this._query, { showBuilderButton: false, sentenceHost: p3 }).render();
    // after the sentence panel, so the button sits at its bottom right corner
    p3.append(this._sentenceHide);
    this._p3 = p3;
    this._setSentenceShown(this._sentenceShown === true);
    this.state = 'rendered';
    this._syncFromDraft();
    return this;
  }

  /**
   * @param {object|null} source DataSource to load as the edit baseline, or null for a blank draft.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  setDataSource(source) {
    this.dataSource = source ? clone(source) : null;
    this.draft = this.dataSource ? clone(this.dataSource) : blankDraft();
    this._baseline = editableFingerprint(this.draft);
    this._acceptedQuery = clone(this.draft?.request?.q);
    this._acceptedRecordTypeId = inferRecordTypeId(this._acceptedQuery);
    this._acceptedFilterForm = clone(this.draft?.presentation?.filterForm || null);
    this._setDirty(false);
    if (this.isRendered) this._syncFromDraft();
    return this;
  }

  /**
   * Replace the draft's expansion rules (edited or extended from a presentation);
   * the draft becomes dirty so the author can save them.
   *
   * @param {Array<object>} rules Expansion rules.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  setRules(rules) {
    if (!this.draft) return this;
    this.draft.request ||= {};
    this.draft.request.rules = clone(Array.isArray(rules) ? rules : []);
    this._markDirty();
    this._renderSummary();
    return this;
  }

  /**
   * Replace the Map or Timeline settings of the draft (changed from a module); the draft becomes dirty.
   *
   * @param {'map'|'timeline'} kind Presentation profile.
   * @param {object} value New profile.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  setPresentation(kind, value) {
    if (!this.draft) return this;
    this.draft.presentation = { ...(this.draft.presentation || {}), [kind]: clone(value) };
    this._markDirty();
    this._renderSummary();
    return this;
  }

  /**
   * Some settings of the draft were saved to the Query Source record: they are no changes any more, other changes
   * (the query) stay.
   *
   * @param {Array<'rules'|'map'|'timeline'>} kinds Saved settings.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  markSettingsSaved(kinds) {
    if (!this.draft || !this.dataSource) return this;
    for (const kind of kinds) {
      if (kind === 'rules') this.dataSource.request = { ...(this.dataSource.request || {}), rules: clone(this.draft.request?.rules) };
      else this.dataSource.presentation = { ...(this.dataSource.presentation || {}), [kind]: clone(this.draft.presentation?.[kind]) };
    }
    this._baseline = editableFingerprint(this.dataSource);
    this._markDirty();
    return this;
  }

  /** @returns {object|null} A clone of the current draft DataSource, with the query input committed. */
  getDraftDataSource() {
    this._commitQueryInput();
    return this.draft ? clone(this.draft) : null;
  }

  /** @returns {*} A clone of the draft's query (`request.q`). */
  getQuery() { return clone(this.draft?.request?.q); }

  /**
   * @param {*} query Query to set as the draft's `request.q`.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  setQuery(query) {
    if (!this.draft) return this;
    this.draft.request.q = clone(query.query || query);
    this.draft.presentation.filterForm = clone(query.filterForm || null);
    this._markDirty();
    if (this.isRendered) this._syncFromDraft();
    return this;
  }

  /** @returns {boolean} Whether the draft has unsaved changes. */
  isDirty() { return this._dirty; }

  /** @returns {boolean} Whether the advanced (presentation configuration) section is expanded. */
  isExpanded() { return this._expanded; }

  /**
   * @param {boolean} value Whether to show the advanced (presentation configuration) section.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  setExpanded(value) {
    this._expanded = value === true;
    if (this._advanced) this._advanced.hidden = !this._showsAdvanced();
    this._syncLayoutButtons();
    this._fitHorizontal();
    return this;
  }

  /**
   * Put the Query Source name where it has room: a full-width line above the query in the
   * vertical layout (p2 can be a narrow button column there), the first line of the
   * buttons (p2) in the horizontal one.
   *
   * @private
   * @returns {void}
   */
  _placeSourceTitle() {
    if (!this._sourceTitle || !this._row || !this._p2) return;
    if (this.orientation === 'horizontal') this._p2.prepend(this._sourceTitle);
    else this._row.prepend(this._sourceTitle);
  }

  /**
   * Offer the inline presentation settings (p4) and More/Less, or not (configuration *Inline Query Source
   * editor*, 2026-12-14). With them the read-only Query Source name is hidden: the Title input has it.
   *
   * @param {boolean} on Whether they are offered.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  setAdvanced(on) {
    this._advancedEnabled = on === true;
    if (this._advanced) this._advanced.hidden = !this._showsAdvanced();
    if (this._advancedButton) this._advancedButton.hidden = !this._advancedEnabled;
    this._syncSourceTitle();
    this._fitHorizontal();
    return this;
  }

  /** @returns {boolean} Whether the inline presentation settings (p4) are shown: offered and expanded. */
  _showsAdvanced() { return this._advancedEnabled && this._expanded; }

  /** @returns {'vertical'|'horizontal'} The current layout. */
  getOrientation() { return this.orientation; }

  /**
   * Lay the editor out for the west pane (vertical) or the north pane (horizontal).
   * Only classes change; nothing is rebuilt.
   *
   * @param {'vertical'|'horizontal'} orientation Layout.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  setOrientation(orientation) {
    this.orientation = orientation === 'horizontal' ? 'horizontal' : 'vertical';
    this._applyOrientation();
    this._syncLayoutButtons();
    this._fitHorizontal();
    return this;
  }

  _applyOrientation() {
    const horizontal = this.orientation === 'horizontal';
    this.container?.classList.toggle('is-horizontal', horizontal);
    this.container?.classList.toggle('is-vertical', !horizontal);
    this._placeSourceTitle();
    // horizontal: the query fills the pane height (minus the sentence), so the height
    // set by resizing it in the vertical layout is put aside and restored on return
    if (!this._query) return;
    if (horizontal) {
      if (this._query.style.height) this._verticalQueryHeight = this._query.style.height;
      this._query.style.height = '';
    } else if (this._verticalQueryHeight) {
      this._query.style.height = this._verticalQueryHeight;
      this._verticalQueryHeight = '';
    }
  }

  /**
   * Show or hide the query sentence (p3). Hidden by default; the glasses button in
   * the query's corner shows it, the × button in the sentence's corner hides it.
   *
   * @private
   * @param {boolean} shown Whether the sentence is shown.
   * @returns {void}
   */
  _setSentenceShown(shown) {
    this._sentenceShown = Boolean(shown);
    this._p3?.classList.toggle('is-off', !this._sentenceShown);
    if (this._sentenceShow) this._sentenceShow.hidden = this._sentenceShown;
    this._fitHorizontal();
  }

  /**
   * Horizontal layout: choose how the p2 and p4 buttons are arranged. In order of
   * preference, with the query at its full width: buttons with captions in one
   * row, then wrapped into more rows (as many as the pane height allows), then
   * without captions (one row, then wrapped). Only when nothing fits does the query
   * shrink to its minimum width, trying the same order again. All buttons have one
   * width. p4 puts its Title after the buttons in one row, or on its own row below
   * them when wrapped.
   */
  /**
   * Switch the simplified interface on or off (Explorer configuration, Interface).
   *
   * @param {boolean} on Whether it is on.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  setSimplified(on) {
    this._simplified = on === true;
    if (this.isRendered) {
      this._applySimplified();
      this._fitHorizontal();
    }
    return this;
  }

  /**
   * Simplified interface: Builder and Save/Add hidden (with `hidden`, so the button
   * fitting counts only Filter); p0, p3, p5 and the presentation settings by the
   * `is-simplified` class; p6 shown instead of p3.
   *
   * @private
   * @returns {void}
   */
  _applySimplified() {
    const on = this._simplified;
    this.container.classList.toggle('is-simplified', on);
    if (this._query) this._query.rows = on ? 1 : 3;
    if (this._builder) this._builder.hidden = on;
    if (this.actionsSlot) this.actionsSlot.hidden = on;
    if (this._saveForReuse) this._saveForReuse.hidden = this.canSaveFilterForReuse?.() === false;
    if (this._facetBuilder) {
      this._facetBuilder.hidden = typeof this.onFacetBuilder !== 'function' || this.canFacetBuilder?.() === false;
    }
  }

  _fitHorizontal() {
    const root = this.container;
    if (!root || !this._row) return;
    const vars = ['--qse-btn-w', '--qse-p2-columns', '--qse-p4-columns'];
    if (this.orientation !== 'horizontal') {
      for (const name of vars) root.style.removeProperty?.(name);
      root.classList.remove('is-collapsed', 'is-wrapped');
      return;
    }
    const width = this._row.clientWidth;
    // the Query Source name takes a line above the buttons
    const height = this._row.clientHeight - (this._sourceTitle && !this._sourceTitle.hidden ? FIT.titleLine : 0);
    if (!(width > 0)) return;
    const visible = (el) => !el.hidden && !el.closest('[hidden]');
    const buttons = [...this._p2.querySelectorAll('.h-btn')].filter(visible).length;
    const advanced = this._showsAdvanced() && !this._simplified;
    const fixed = this._p5.offsetWidth || 22;
    const maxRows = Math.max(1, Math.floor((height + FIT.gap) / (FIT.button + FIT.gap)));
    const span = (count, size) => count * size + (count - 1) * FIT.gap;
    const layout = (query, size, rows) => {
      const p2 = Math.ceil(buttons / rows);
      const p4 = rows === 1 ? FIT.config : Math.ceil(FIT.config / (rows - 1));
      let total = query + FIT.paneGap + span(p2, size) + FIT.paneGap + fixed;
      if (advanced) total += FIT.paneGap + FIT.p4Padding + span(p4, size) + (rows === 1 ? FIT.gap + FIT.title : 0);
      return { size, rows, p2, p4, fits: total <= width };
    };
    let chosen = null;
    for (const query of [FIT.queryMax, FIT.queryMin]) {
      for (const size of [FIT.captioned, FIT.button]) {
        for (let rows = 1; rows <= maxRows && !chosen; rows++) {
          const candidate = layout(query, size, rows);
          if (candidate.fits) chosen = candidate;
        }
      }
      if (chosen) break;
    }
    chosen ||= layout(FIT.queryMin, FIT.button, maxRows);
    root.classList.toggle('is-collapsed', chosen.size === FIT.button);
    root.classList.toggle('is-wrapped', chosen.rows > 1);
    root.style.setProperty('--qse-btn-w', `${chosen.size}px`);
    root.style.setProperty('--qse-p2-columns', `repeat(${chosen.p2}, ${chosen.size}px)`);
    root.style.setProperty('--qse-p4-columns', chosen.rows === 1
      ? `repeat(${FIT.config}, ${chosen.size}px) ${FIT.title}px`
      : `repeat(${chosen.p4}, ${chosen.size}px)`);
  }

  /**
   * Icons and titles of the p5 buttons. Layout: ellipsis-vertical in the vertical
   * layout, ellipsis (horizontal) in the horizontal one; hidden when the layout cannot
   * change (compact mode). More/Less: double angle pointing where the settings
   * open or close - down/up in the vertical layout, right/left in the horizontal one.
   *
   * @private
   * @returns {void}
   */
  _syncLayoutButtons() {
    const horizontal = this.orientation === 'horizontal';
    if (this._layoutButton) {
      this._layoutButton.hidden = typeof this.canChangeLayout === 'function' && this.canChangeLayout() !== true;
      setIcon(this._layoutButton, horizontal ? 'fa-ellipsis' : 'fa-ellipsis-vertical');
      setTitle(this._layoutButton, horizontal ? $HR('Switch to the vertical layout') : $HR('Switch to the horizontal layout'));
    }
    if (this._advancedButton) {
      const icon = horizontal
        ? (this._expanded ? 'fa-angles-left' : 'fa-angles-right')
        : (this._expanded ? 'fa-angles-up' : 'fa-angles-down');
      setIcon(this._advancedButton, icon);
      setTitle(this._advancedButton, this._expanded ? $HR('Hide the presentation settings') : $HR('Show the presentation settings'));
      this._advancedButton.setAttribute('aria-expanded', String(this._expanded));
    }
  }

  /**
   * Switch between the vertical (west) and horizontal (north) layout.
   *
   * @private
   * @returns {void}
   */
  _switchLayout() {
    if (typeof this.canChangeLayout === 'function' && this.canChangeLayout() !== true) return;
    const orientation = this.orientation === 'horizontal' ? 'vertical' : 'horizontal';
    if (typeof this.onLayoutChange === 'function') this.onLayoutChange(orientation);
    else this.setOrientation(orientation);
  }

  /** @returns {QuerySourceEditor} this, for chaining. Discards the draft and reloads it from the last committed DataSource. */
  resetDraft() { this.setDataSource(this.dataSource); return this; }

  /**
   * Clear the query and detach the draft from a persisted Query Source, clearing
   * its title and presentation settings. A parameterized query becomes an empty,
   * editable one.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  clearSettings() {
    if (!this.draft) return this;
    this.draft.reference = { type: 'query', id: null, key: 'query:draft' };
    this.draft.title = '';
    this.draft.request ||= {};
    this.draft.request.q = '';
    this.draft.request.rules = [];
    this.draft.request.rulesonly = 0;
    this.draft.presentation ||= {};
    this.draft.presentation.data = null;
    this.draft.presentation.map = null;
    this.draft.presentation.graph = null;
    this.draft.presentation.timeline = null;
    this.draft.presentation.filterForm = null;
    delete this.draft.meta;
    // nothing is left to protect: the next query starts a new record type
    this._acceptedQuery = '';
    this._acceptedRecordTypeId = null;
    this._acceptedFilterForm = null;
    this._markDirty();
    this._syncFromDraft();
    return this;
  }
  /**
   * @param {object|null} [source] DataSource to adopt as committed; defaults to the current draft.
   * @returns {QuerySourceEditor} this, for chaining.
   */
  markCommitted(source = null) {
    if (source) this.setDataSource(source);
    else {
      this.dataSource = this.draft ? clone(this.draft) : null;
      this._baseline = editableFingerprint(this.draft);
      this._setDirty(false);
    }
    return this;
  }

  _commitQueryInput() {
    if (!this.draft || !this._query || this._query.readOnly) return;
    this.draft.request ||= {};
    this.draft.request.q = parseQueryText(this._query.value);
  }

  /** Commit the query input and invoke `onExecute` with the draft DataSource, if a query is present. */
  async execute() {
    this._commitQueryInput();
    if (!(await this._ensureRecordTypeConsistency())) return null;
    const source = this.getDraftDataSource();
    if (!hasQuery(source?.request?.q) || typeof this.onExecute !== 'function') return null;
    return this.onExecute(source);
  }

  /**
   * Explicit Filter-button click. After a search actually ran, dispatch a bubbling
   * `h-query-source-run` event (hosts may then hide the editor, e.g. the compact
   * drawer). Enter in the query box and a parameterized query, which opens the
   * Filter Form instead, do not dispatch it.
   */
  async _runClicked() {
    this._commitQueryInput();
    const query = this.draft?.request?.q;
    const searches = hasQuery(query) && !hasQueryParameters(query);
    const result = await this.execute();
    if (searches && result != null) {
      this.container?.dispatchEvent(new CustomEvent('h-query-source-run', { bubbles: true }));
    }
  }

  /**
   * Commit the query input and invoke `onApply` with the draft DataSource, if a query
   * is present. Called after each presentation dialog is applied.
   */
  async apply() {
    this._commitQueryInput();
    if (!(await this._ensureRecordTypeConsistency())) return null;
    const source = this.getDraftDataSource();
    if (!hasQuery(source?.request?.q) || typeof this.onApply !== 'function') return null;
    return this.onApply(source);
  }

  /**
   * p6 Filter builder (simplified interface): the legacy search builder with the
   * query text; its result replaces the query (and drops a Filter Form) and runs.
   * Without the legacy builder, our Filter Builder.
   *
   * @private
   * @returns {Promise<void>}
   */
  async _openP6Builder() {
    if (typeof this.openSearchBuilder !== 'function') return this._openBuilder();
    if (!this.draft) return;
    this._commitQueryInput();
    let text;
    try {
      text = await this.openSearchBuilder(queryText(this.draft.request.q));
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return;
    }
    if (text == null || String(text).trim() === '') return;
    this.draft.request.q = parseQueryText(String(text));
    if (this.draft.presentation) this.draft.presentation.filterForm = null;
    if (!(await this._ensureRecordTypeConsistency())) return;
    this._markDirty();
    this._syncFromDraft();
    await this.execute();
  }

  async _openBuilder() {
    if (!this.draft || typeof this.openFilterBuilder !== 'function') return;
    const query = await this.openFilterBuilder(clone(this.draft.request.q),
      clone(this.draft.presentation?.filterForm || null));
    if (query == null) return;
    this.draft.request.q = clone(query.query || query);
    this.draft.presentation.filterForm = clone(query.filterForm || null);
    if (!(await this._ensureRecordTypeConsistency())) return;
    this._markDirty();
    this._syncFromDraft();
    await this.execute();
  }

  /** Open the native expansion-rules editor and apply the result to the draft. */
  async openRuleBuilder() {
    if (!this.draft || !(await this._ensureRecordTypeConsistency())) return;
    const editor = new HRuleBuilder({ dbdefs: this.dbdefs, lang: this.lang, describeRules: this.describeRules });
    editor.setRules(this.draft.request.rules || []).setRecordTypes([this._recordTypeId()]);
    const rules = await editor.open({ dataSource: this.getDraftDataSource() });
    // Cancel resolves null; an unchanged Apply changes nothing either
    if (!rules || JSON.stringify(rules) === JSON.stringify(this.draft.request.rules || [])) return;
    this.draft.request.rules = clone(rules);
    this._settingsChanged();
  }

  /** Open the Data-presentation column field-set editor and apply the result to the draft. */
  async openFieldSetEditor() {
    if (!(await this._ensureRecordTypeConsistency())) return;
    return this._openFieldEditor('Column fields', new HFieldSetEditor({ dbdefs: this.dbdefs }),
      this.draft?.presentation?.data?.fields || [],
      (value) => { this._ensurePresentation('data').fields = value; });
  }

  /** Open the Map geographic-field and viewport/zoom editor and apply the result to the draft. */
  async openGeoFieldSelector() {
    if (!this.draft || !(await this._ensureRecordTypeConsistency())) return;
    const editor = new HGeoFieldSelector({
      dbdefs: this.dbdefs, editSymbology: this.editSymbology, query: this.draft.request?.q ?? null,
      defaults: this._defaultFields().geo
    });
    editor.setRecordType(this._recordTypeId());
    editor.setMapProfile(this.draft.presentation?.map || {});
    const applied = await this._showEditorDialog('Geographic fields', editor, () => editor.getMapProfile());
    if (!applied) return;
    // no network: no key, as in a source made before
    if (!applied.network) delete applied.network;
    if (JSON.stringify(applied) === JSON.stringify(this.draft.presentation?.map || {})) return;
    this.draft.presentation.map = applied;
    this._settingsChanged();
  }

  /** Open the Timeline date/year field editor and apply the result to the draft. */
  async openTimeFieldSelector() {
    if (!(await this._ensureRecordTypeConsistency())) return;
    return this._openFieldEditor('Time fields', new HTimeFieldSelector({ dbdefs: this.dbdefs, defaults: this._defaultFields().time }),
      (this.draft?.presentation?.timeline?.fields || []).map((field) => typeof field === 'object' ? field : { field }),
      (value) => { this._ensurePresentation('timeline').fields = value.map((item) => item.field); });
  }

  /** @returns {{geo: string[], time: string[]}} Default fields of the configuration for the query of the draft. */
  _defaultFields() {
    return defaultSourceFields(this.dbdefs, this.draft?.request?.q ?? null, this.sourceDefaults?.() || null);
  }

  async _openFieldEditor(title, editor, value, apply) {
    if (!this.draft) return;
    editor.setRecordType(this._recordTypeId()).setValue(value);
    const result = await this._showEditorDialog(title, editor, () => editor.getValue());
    if (!result) return;
    const before = editableFingerprint(this.draft);
    apply(result);
    // an unchanged Apply does not reload the modules
    if (editableFingerprint(this.draft) !== before) this._settingsChanged();
  }

  /** A presentation dialog was applied: mark the draft dirty and apply it to the modules at once. */
  _settingsChanged() {
    this._markDirty();
    this._renderSummary();
    void this.apply();
  }

  _showEditorDialog(title, editor, getResult) {
    return showHelperDialog(title, editor, getResult);
  }

  _configRow(label, key, icon, onEdit, hint = '') {
    const row = div('h-qse-config-row');
    const edit = button('', hint ? $HR(hint) : `${$HR('Edit')} ${$HR(label)}`, onEdit);
    edit.classList.add('h-qse-config-edit');
    edit.dataset.hint = edit.title;
    edit.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i><span class="h-qse-config-caption">${escapeHtml($HR(label))}…</span>`;
    edit.setAttribute('aria-label', $HR(label));
    const value = div('h-qse-config-value h-muted'); value.dataset.summary = key;
    row.append(edit, value); return row;
  }

  _syncFromDraft() {
    if (!this._query || !this.draft) return;
    const q = this.draft.request.q;
    if (this._title) this._title.value = this.draft.title || '';
    this._syncSourceTitle();

    // Always keep the real query visible in the editor.  Structured JSON is
    // displayed as JSON; only parameterized JSON is protected from direct edits.
    const queryText = queryToInputText(q);
    this._query.hidden = false;
    this._query.disabled = false;
    this._query.readOnly = false;
    this._query.value = queryText;

    const parameterized = isParameterizedQuery(q);
    this._query.disabled = false;
    this._query.readOnly = parameterized;
    this._query.title = parameterized
      ? $HR('Parameterized queries are edited in Filter Builder.')
      : '';

    this._syncingDraft = true;
    try { this.inlineHelper?.refreshSentence?.(); }
    finally { this._syncingDraft = false; }

    // HFilterInlineHelper must never become the owner of the query input value.
    // Re-assert the draft value after its sentence refresh so datasource loading
    // cannot leave h-qse-query blank.
    if (this._query.value !== queryText) this._query.value = queryText;

    this._renderSummary();
    this._updateControlState();
  }

  /**
   * The read-only Query Source name: shown while the draft is attached to a saved Query
   * Source (chosen in a list or a module, or just saved); hidden after Clear and a record
   * type change, which detach it, and with the inline settings (their Title input has it).
   *
   * @private
   * @returns {void}
   */
  _syncSourceTitle() {
    if (!this._sourceTitle) return;
    const attached = this.draft?.reference?.type === 'source' && !this._advancedEnabled;
    const title = attached ? String(this.draft.title || '').trim() : '';
    this._sourceTitle.hidden = !title;
    this._sourceTitle.title = title ? `${$HR('Query Source')}: ${title}` : '';
    this._sourceTitle.innerHTML = title
      ? `<i class="fa-solid fa-bookmark" aria-hidden="true"></i><span class="h-qse-source-title-text">${escapeHtml(title)}</span>`
      : '';
    this.container?.classList.toggle('has-source-title', !!title);
  }

  _renderSummary() {
    if (!this.draft) return;
    const q = this.draft.request?.q;
    void this._renderRuleSummary();
    setSummary(this.container, 'fields', summarizeFields(this.draft.presentation?.data?.fields, this.dbdefs, 'default'));
    const map = this.draft.presentation?.map || {};
    let geo = summarizeFields(map.geoFields, this.dbdefs, 'default');
    if (map.dynamicRequests) geo += ` · ${$HR('load by extent')}`;
    const network = describeNetwork(map.network, $HR);
    if (network) geo += ` · ${network}`;
    if (map.geoOutputMode === 'features') geo += ` · ${$HR('individual linked map features')}`;
    if (map.minZoom != null || map.maxZoom != null) geo += ` · zoom ${map.minZoom ?? 0}–${map.maxZoom ?? 22}`;
    setSummary(this.container, 'geo', geo);
    setSummary(this.container, 'time', summarizeFields(this.draft.presentation?.timeline?.fields, this.dbdefs, 'default'));
  }

  async _renderRuleSummary() {
    const rules = Array.isArray(this.draft?.request?.rules) ? this.draft.request.rules : [];
    if (!rules.length) { setSummary(this.container, 'rules', $HR('none')); return; }
    let rows = rules;
    if (typeof this.describeRules === 'function') {
      try { rows = await this.describeRules(rules) || rules; } catch { rows = rules; }
    }
    const labels = rows.map((r, i) => r?.title || r?.description || r?.name || `${$HR('Rule')} ${i + 1}`);
    setSummary(this.container, 'rules', summarizeLabels(labels, 'rule'));
  }

  _describe(q) { try { return queryDescribe(q, { dbdefs: this.dbdefs, vocabulary: queryVocabulary, lang: this.lang }); } catch { return ''; } }
  _recordTypeId() { return inferRecordTypeId(this.draft?.request?.q); }
  _ensurePresentation(key) { this.draft.presentation ||= {}; this.draft.presentation[key] ||= {}; return this.draft.presentation[key]; }
  _markDirty() { this._setDirty(editableFingerprint(this.draft) !== this._baseline); }
  _setDirty(value) {
    const next = value === true;
    this._dirty = next;
    this.container?.classList.toggle('is-dirty', next);
    // Dirty-state notification must be side-effect free. In particular, do not
    // call getDraftDataSource() here because it commits the current textarea
    // value back into the draft. During setDataSource() the textarea has not
    // yet been synchronized, so doing that would overwrite request.q with ''.
    this.onDirtyChange?.(next, this.draft ? clone(this.draft) : null);
  }

  _updateControlState() {
    const current = this._query?.readOnly ? this.draft?.request?.q
      : parseQueryText(this._query?.value ?? '');
    const enabled = hasQuery(current);
    if (this._run) this._run.disabled = !enabled;
  }

  /** Return a persisted Query Source draft with an automatic human-readable title when blank. */
  prepareDraftForSave() {
    this._commitQueryInput();
    const source = this.getDraftDataSource();
    if (!source) return source;
    if (!String(source.title || '').trim()) source.title = this._suggestTitle(source.request?.q);
    return source;
  }

  _suggestTitle(query) {
    const description = String(this._describe(query) || '').trim().replace(/^Find\s+/i, '').trim();
    return description || $HR('Query Source');
  }

  /** True when a transient query has Query Source-specific configuration worth protecting on navigation. */
  hasConfiguredFields() {
    const d = this.draft || {};
    const p = d.presentation || {};
    return (Array.isArray(d.request?.rules) && d.request.rules.length > 0)
      || hasProfile(p.data) || hasProfile(p.map) || hasProfile(p.graph) || hasProfile(p.timeline) || hasProfile(p.filterForm);
  }

  /**
   * @private
   * @param {object|null} [filterForm] Filter Form of the new query, kept.
   * @returns {void}
   */
  _detachForRecordTypeChange(filterForm = null) {
    if (!this.draft) return;
    this.draft.reference = { type: 'query', id: null, key: 'query:draft' };
    this.draft.title = '';
    this.draft.request ||= {};
    this.draft.request.rules = [];
    this.draft.request.rulesonly = 0;
    this.draft.presentation = { data: null, map: null, graph: null, timeline: null, filterForm: clone(filterForm) };
    this.draft.count = null;
    this.draft.origin = 'search';
  }

  async _ensureRecordTypeConsistency() {
    if (!this.draft) return true;
    const query = clone(this.draft.request?.q);
    const filterForm = clone(this.draft.presentation?.filterForm || null);
    const nextType = inferRecordTypeId(query);
    const previousType = this._acceptedRecordTypeId;
    if (!(previousType > 0) || !(nextType > 0) || previousType === nextType) {
      if (nextType > 0) this._acceptedRecordTypeId = nextType;
      this._acceptedQuery = query;
      this._acceptedFilterForm = filterForm;
      return true;
    }

    // a Filter Form that changed with the query belongs to the new query
    const freshForm = JSON.stringify(filterForm) !== JSON.stringify(this._acceptedFilterForm ?? null);

    // another record type detaches from the Query Source without asking (2026-12-14)
    this._detachForRecordTypeChange(freshForm ? filterForm : null);
    this._acceptedRecordTypeId = nextType;
    this._acceptedQuery = query;
    this._acceptedFilterForm = freshForm ? filterForm : null;
    this._markDirty();
    this._syncFromDraft();
    return true;
  }

  /** Tear down the inline query helper and the widget itself. */
  async destroy() { this._fitObserver?.disconnect(); this._fitMutations?.disconnect(); await this.inlineHelper?.destroy?.(); this.inlineHelper = null; await super.destroy(); }
}

/**
 * Horizontal layout sizes (px), mirrored in QuerySourceEditor.css: button height and
 * gap, button width with and without caption, query width range, the gap between
 * panes, the p4 left padding, the number of p4 config buttons, and the Title width
 * (4 buttons without captions); the line of the Query Source name above the buttons.
 */
const FIT = { button: 30, gap: 4, captioned: 90, queryMin: 270, queryMax: 600, paneGap: 6, p4Padding: 8, config: 4, title: 4 * 30 + 3 * 4, titleLine: 20 };

function div(className) { const el = document.createElement('div'); el.className = className; return el; }
function iconCaption(icon, caption) { return `<i class="fa-solid ${icon}" aria-hidden="true"></i><span class="h-qse-caption">${escapeHtml(caption)}</span>`; }
function iconButton(icon, title, handler, className) {
  const b = button('', title, handler, `heurist-icon-button ${className}`);
  b.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i>`;
  b.setAttribute('aria-label', title);
  return b;
}
function setIcon(b, icon) { b.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i>`; }
function setTitle(b, title) { b.title = title; b.setAttribute('aria-label', title); }
function button(text, title, handler, className = 'h-btn h-btn-small') { const b = document.createElement('button'); b.type = 'button'; b.className = className; b.textContent = text; b.title = title; b.addEventListener('click', handler); return b; }
function clone(value) { return value == null ? value : (typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value))); }
function summarizeFields(value, dbdefs, emptyLabel = 'default') {
  const values = Array.isArray(value) ? value : [];
  const labels = values.map((item) => { const field = typeof item === 'object' ? item?.field : item; return (typeof item === 'object' && item?.title) || fieldCodeLabel(field, dbdefs) || String(field || ''); }).filter(Boolean);
  return labels.length ? summarizeLabels(labels, 'field') : $HR(emptyLabel);
}
function summarizeLabels(labels, noun) {
  if (!labels.length) return $HR('None');
  const shown = labels.slice(0, 3).join(', ');
  const rest = labels.length - 3;
  return rest > 0 ? `${shown} · ${rest} ${$HR('more ' + noun + (rest === 1 ? '' : 's'))}` : shown;
}
function setSummary(root, key, text) {
  const el = root?.querySelector(`[data-summary="${key}"]`);
  if (!el) return;
  el.textContent = text;
  // horizontal layout hides the value: the button tooltip carries it
  const edit = el.parentElement?.querySelector('.h-qse-config-edit');
  if (edit) edit.title = `${edit.dataset.hint || ''}\n${$HR('Current')}: ${text}`.trim();
}
function editableFingerprint(source) {
  if (!source) return '';
  const request = source.request || {};
  const presentation = source.presentation || {};
  return JSON.stringify({
    title: source.title || '',
    request: {
      q: request.q ?? null,
      rules: request.rules ?? null,
      rulesonly: request.rulesonly ?? null,
      filter: request.filter ?? null,
      sort: request.sort ?? null
    },
    presentation: {
      data: presentation.data ?? null,
      map: presentation.map ?? null,
      graph: presentation.graph ?? null,
      timeline: presentation.timeline ?? null,
      filterForm: presentation.filterForm ?? null
    }
  });
}
function blankDraft() { return { reference: { type: 'query', id: null, key: 'query:draft' }, title: null, request: { q: '' }, presentation: { data: null, map: null, graph: null, timeline: null, filterForm: null } }; }
function hasQuery(q) { return q != null && (typeof q !== 'string' || q.trim().length > 0); }
function hasProfile(value) { return value != null && (typeof value !== 'object' || Object.keys(value).length > 0); }
function queryToInputText(query) {
  if (query == null) return '';
  if (typeof query === 'string') return query;
  try { return JSON.stringify(query); } catch { return String(query); }
}
function parseQueryText(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        && !('q' in parsed) && !('builderModel' in parsed) && !('parameters' in parsed)
        ? [parsed] : parsed;
    } catch { /* keep plain query text until Builder/validation handles it */ }
  }
  return value;
}
function isParameterizedQuery(query) { return hasQueryParameters(query); }

function escapeHtml(value) { return String(value ?? '').replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
/** A p6 icon button with its caption beside the icon. */
function captionedIcon(b, caption) {
  const label = document.createElement('span');
  label.className = 'h-qse-p6-caption';
  label.textContent = caption;
  b.classList.add('h-qse-p6-button');
  b.append(label);
  return b;
}
/** The query as text, as the legacy saved filter editor takes it. */
function queryText(query) {
  if (query == null) return '';
  return typeof query === 'string' ? query : JSON.stringify(query);
}
