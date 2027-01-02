/**
 * @file ExplorerControlPanel.js
 * @brief Coordinates Explorer left/right command rails and ephemeral flyouts.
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

import { $HR, applyI18n, HMsg, InlineHelp } from '#shared/ui';
import { ownerSections } from '#shared/utils/ownerSections.js';
import { HFilter } from '#shared/widgets/filter/HFilter.js';
import { WORKSPACE_SEARCH_MIN } from '#shared/data/workspaces.js';
import { ALL_SOURCES, OTHER_USERS } from '../workspaces/WorkspaceManager.js';
import { isModuleUsed, MODULE_TYPES, moduleTypesInOrder } from '../core/ExplorerUiConfig.js';
import { ExplorerRail } from './ExplorerRail.js';
import { ExplorerConfigurationDialog } from './config/ExplorerConfigurationDialog.js';
import { ExplorerOptionsPopup } from './ExplorerOptionsMenu.js';
import './ExplorerControlPanel.css';

/**
 * Owns Explorer command rails but delegates presentation geometry to LayoutManager.
 *
 * Left rail commands operate on search/navigation. Right rail commands operate
 * on presentation visibility and tools. Navigation panels (Favorites, History,
 * Workspace, Saved Filters, Record Types, Query Sources) are ephemeral overlays
 * over the Explorer workspace.
 */
export class ExplorerControlPanel {
  /**
   * @param {object} options Control panel options.
   * @param {import('../core/ExplorerApplication.js').ExplorerApplication} options.application Explorer application.
   */
  constructor({ application } = {}) {
    this.application = application;
    this.activeTool = null;
    this.pinnedPanels = new Map();
    this._savedFilterView = { text: '', type: '' };
    // owner sections the user collapsed, per list ('filters' | 'sources')
    this._collapsedOwners = { filters: new Set(), sources: new Set(), workspaces: new Set() };
    this._recordTypeView = { sort: 'usage', groups: false };
    this._querySourceView = { text: '', kinds: [] };
    // the list of workspaces in place of the query sources (plan 21b); opened from "Selected"
    this._workspaceChooser = false;
    this._chooserFromSelected = false;
    this._workspaceView = null;
    this._onDocumentPointerDown = (event) => this._handleOutsidePointer(event);
    this._onWindowBlur = () => {
      setTimeout(() => {
        if (document.activeElement?.tagName === 'IFRAME') {
          this.closeToolPanel();
        }
      }, 0);
    };
  }

  /**
   * Mounts both rails and the shared ephemeral tool flyout.
   *
   * @param {HTMLElement} parent Explorer root element.
   * @returns {Promise<HTMLElement>} Left rail element.
   */
  async mount(parent) {
    this.parent = parent;

    this.leftRail = new ExplorerRail({
      side: 'left',
      followPointer: false,
      buttons: leftButtons(),
      // "In panes" toolbar: no Search button, the editor stays shown
      onRailClick: () => {
        if (this._toolbarPosition !== 'panes') this.openSearch(this.leftRail?.getButtonElement('search'));
      }
    });
    this.leftRail.mount(parent);
    this.leftRail.addEventListener('toolselect', (event) => this._handleLeftTool(event.detail.id));

    this.rightRail = new ExplorerRail({
      side: 'right',
      buttons: rightButtons()
    });
    this.rightRail.mount(parent);
    this.rightRail.addEventListener('toolselect', (event) => this._handleRightTool(event.detail.id));
    this.rightRail.addEventListener('viewmodechange', (event) => this._onRightViewModeChange(event.detail.mode));

    this._buildFlyout(parent);
    this.applyModuleOrder(this.application.uiConfigValue);
    this._syncPresentationButtons();
    this.applyToolbarConfig(this.application.uiConfigValue?.toolbar);

    document.addEventListener('pointerdown', this._onDocumentPointerDown, true);
    window.addEventListener('blur', this._onWindowBlur);
    applyI18n(parent);
    return this.leftRail.element;
  }

  /**
   * Show or hide the authoring pane (Query Source editor or runtime Filter Form).
   *
   * @param {HTMLElement|null} [anchor] Element to anchor the flyout to; defaults to the rail's Search button.
   * @returns {Promise<boolean|undefined>} Whether the editor is visible after toggling.
   */
  async openSearch(_anchor = null) {
    this.closeToolPanel();
    const visible = await this.application.toggleQuerySourceEditor?.();
    this.syncAuthoringButtons();
    return visible;
  }

  /**
   * Opens the Favorites panel over the Explorer workspace.
   *
   * @param {HTMLElement|null} [anchor] Element to anchor the flyout to; defaults to the rail's Favorites button.
   */
  openFavorites(anchor = null) {
    if (this._dockList('favorites')) return;
    if (this._toggleIfActive('favorites')) return;
    this._setActiveTool('favorites');
    this._showToolPanel(
      'Favorites',
      this._buildFavoritesPanel(),
      anchor || this.leftRail?.getButtonElement('favorites')
    );
  }

  /**
   * Opens the DataSource History panel over the Explorer workspace.
   *
   * @param {HTMLElement|null} [anchor] Element to anchor the flyout to; defaults to the rail's History button.
   */
  openHistory(anchor = null) {
    if (this._dockList('history')) return;
    if (this._toggleIfActive('history')) return;
    this._setActiveTool('history');
    this._showToolPanel(
      'History',
      this._buildHistoryPanel(),
      anchor || this.leftRail?.getButtonElement('history')
    );
  }

  /**
   * Opens the list of workspaces (plan 21b; 2027-01-02, before that "Selected"); a second click closes it. Over an open
   * "Selected" it is shown in its place.
   *
   * @param {HTMLElement|null} [anchor] Element to anchor the flyout to; defaults to the rail's Workspace button.
   */
  openWorkspace(anchor = null) {
    if (this._dockList('workspace')) return;
    if (this._sourcesListId() === 'workspace' && !this._workspaceChooser) {
      this._showWorkspaceChooser();
      return;
    }
    if (this._toggleIfActive('workspace')) return;
    this._startWorkspaceChooser();
    this._setActiveTool('workspace');
    this._showToolPanel(
      this._sourcesTitle('workspace'),
      this._buildWorkspacePanel(),
      anchor || this.leftRail?.getButtonElement('workspace'),
      { fullHeight: true, headerActions: this._sourcesHeaderActions('workspace') }
    );
  }

  /**
   * Opens the Saved Filters panel over the Explorer workspace.
   *
   * @param {HTMLElement|null} [anchor] Element to anchor the flyout to; defaults to the rail's Saved Filters button.
   */
  openSavedFilters(anchor = null) {
    if (this._dockList('saved-filters')) return;
    if (this._toggleIfActive('saved-filters')) return;
    this._setActiveTool('saved-filters');
    this._showToolPanel(
      'Saved Filters',
      this._buildSavedFiltersPanel(),
      anchor || this.leftRail?.getButtonElement('saved-filters'),
      { fullHeight: true }
    );
  }

  /**
   * Opens the Record Types panel over the Explorer workspace.
   *
   * @param {HTMLElement|null} [anchor] Element to anchor the flyout to; defaults to the rail's Record Types button.
   */
  openRecordTypes(anchor = null) {
    if (this._dockList('record-types')) return;
    if (this._toggleIfActive('record-types')) return;
    this._setActiveTool('record-types');
    this._showToolPanel(
      'Record Types',
      this._buildRecordTypesPanel(),
      anchor || this.leftRail?.getButtonElement('record-types'),
      { fullHeight: true }
    );
  }

  /**
   * Opens the Query Sources panel over the Explorer workspace.
   *
   * @param {HTMLElement|null} [anchor] Element to anchor the flyout to; defaults to the rail's Query Sources button.
   */
  openQuerySources(anchor = null) {
    if (this._dockList('query-sources')) return;
    if (this._toggleIfActive('query-sources')) return;
    this._workspaceChooser = false;
    this._setActiveTool('query-sources');
    this._showToolPanel(
      this._sourcesTitle('query-sources'),
      this._buildQuerySourcesPanel(),
      anchor || this.leftRail?.getButtonElement('query-sources'),
      { fullHeight: true, headerActions: this._sourcesHeaderActions('query-sources') }
    );
  }

  /**
   * Re-renders the currently open flyout's list content in place, if one of the
   * list-backed panels (Favorites, History, Workspace, Saved Filters, Record
   * Types, or Query Sources) is open.
   *
   * @returns {void}
   */
  refreshNavigationLists() {
    if (this.dockedList && this._dockedListBody?.isConnected) {
      const definition = DOCKED_LISTS[this.dockedList];
      this._dockedListBody.replaceChildren(definition.build.call(this));
      if (definition.heading) {
        this._dockedHeading.textContent = definition.heading.call(this);
        this._dockedHeading.title = this._dockedHeading.textContent;
        setHeaderIcon(this._dockedIcon, this._listIcon(this.dockedList));
        this._dockedActions.replaceChildren(...definition.actions.call(this));
      }
      applyI18n(this._dockedListBody);
    }
    if (this.flyout?.hidden) return;
    if (this.flyout && SOURCES_LISTS.includes(this.activeTool)) {
      this.flyoutTitle.textContent = this._sourcesTitle(this.activeTool);
      setHeaderIcon(this.flyoutIcon, this._listIcon(this.activeTool));
      this.flyoutExtra.replaceChildren(...this._sourcesHeaderActions(this.activeTool));
    }
    if (this.activeTool === 'favorites') {
      this.flyoutBody.replaceChildren(this._buildFavoritesPanel());
    } else if (this.activeTool === 'history') {
      this.flyoutBody.replaceChildren(this._buildHistoryPanel());
    } else if (this.activeTool === 'workspace') {
      this.flyoutBody.replaceChildren(this._buildWorkspacePanel());
    } else if (this.activeTool === 'saved-filters') {
      this.flyoutBody.replaceChildren(this._buildSavedFiltersPanel());
    } else if (this.activeTool === 'record-types') {
      this.flyoutBody.replaceChildren(this._buildRecordTypesPanel());
    } else if (this.activeTool === 'query-sources') {
      this.flyoutBody.replaceChildren(this._buildQuerySourcesPanel());
    }
  }

  /**
   * Opens the query-language help over the Explorer root (Help in the Query Source editor).
   */
  openFilterHelp() {
    this.filterHelpOverlay ||= new InlineHelp({
      parent: this.application.container,
      moduleName: 'explorer',
      fileBase: 'searchQueryLanguage'
    });
    this.filterHelpOverlay.open();
  }

  /**
   * Closes the currently visible ephemeral tool panel.
   *
   * @returns {boolean} True when a panel existed.
   */
  closeToolPanel() {
    if (!this.flyout) {
      return false;
    }

    this.flyout.hidden = true;
    this.flyout.classList.remove('open');
    this._setActiveTool(null);
    return true;
  }

  /**
   * Filters, Entities, Sources, Favorites, History and Workspace in the docked mode:
   * toggle the list in the West pane instead of opening the popup.
   *
   * @private
   * @param {string} id List id (a key of `DOCKED_LISTS`).
   * @returns {boolean} Whether the list is docked (the click is handled here).
   */
  _dockList(id) {
    if (this.application.isListsDocked?.() !== true || !DOCKED_LISTS[id]) return false;
    void this._toggleDockedList(id);
    return true;
  }

  /**
   * One docked list at a time, like the modules of one pane: a click shows the list,
   * a second click hides it. A Filter Form covering the West pane is closed first:
   * the editor and the list come back.
   *
   * @private
   * @param {string} id List id.
   * @returns {Promise<void>}
   */
  async _toggleDockedList(id) {
    const dock = this.application.authoringDock;
    if (!dock) return;
    this.closeToolPanel();
    // a closed (collapsed) search pane is reopened with the list: one click, even when
    // that list was the one shown before (2026-10-14)
    const reopened = this._reopenSearchPane();
    const formClosed = await this.application.closeCoveringFilterForm?.();
    // the Workspace button is for the list of workspaces: over "Selected" it does not hide the panel
    const same = this.dockedList === id && (id !== 'workspace' || this._workspaceChooser);
    if (!formClosed && !reopened && same && dock.isListShown()) {
      // "In panes": a click on the shown list's button keeps it, so the search pane
      // is not collapsed by it (2026-10-15)
      if (this._toolbarPosition !== 'panes') dock.setListShown(false);
    } else if (id === 'workspace') {
      this._showWorkspaceChooser();
    } else {
      this._showDockedList(id);
    }
    this.syncAuthoringButtons();
  }

  /**
   * The search pane was opened with its expand button: show the Saved Filters list
   * (docked lists only) unless another list is shown (2026-10-14).
   *
   * @returns {boolean} Whether the Saved Filters list was opened.
   */
  showDefaultList() {
    const dock = this.application.authoringDock;
    if (!dock || this.application.isListsDocked?.() !== true || dock.isListShown()) return false;
    this._showDockedList('saved-filters');
    this.syncAuthoringButtons();
    return true;
  }

  /**
   * "In panes" toolbar: the toolbar buttons sit in the search (West) pane; a click on
   * one while that pane is collapsed (`«`) opens it again.
   *
   * @private
   * @returns {boolean} Whether the pane was collapsed and is now open.
   */
  _reopenSearchPane() {
    const cardinal = this.application.authoringDock?.cardinal;
    if (this._toolbarPosition !== 'panes' || cardinal?.state?.west?.collapsed !== true) return false;
    cardinal.expand('west');
    return true;
  }

  /**
   * Render a list into the West pane's list host and show it.
   *
   * @private
   * @param {string} id List id.
   * @param {{chooser?: boolean}} [options] `chooser`: the list of workspaces ('workspace' only).
   * @returns {void}
   */
  _showDockedList(id, { chooser = false } = {}) {
    const dock = this.application.authoringDock;
    const definition = DOCKED_LISTS[id];
    this._workspaceChooser = chooser;
    const panel = document.createElement('section');
    panel.className = 'h-explorer-pinned-tool h-explorer-docked-list';
    panel.dataset.list = id;

    const header = document.createElement('div');
    header.className = 'h-toolbar h-explorer-pinned-tool-header';
    const heading = document.createElement('strong');
    heading.className = 'h-i18n';
    heading.textContent = definition.heading ? definition.heading.call(this) : definition.title;
    heading.title = heading.textContent;
    this._dockedIcon = headerIcon(this._listIcon(id));
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'heurist-icon-button';
    close.title = $HR('Close');
    close.setAttribute('aria-label', close.title);
    close.innerHTML = '<span class="fa-solid fa-xmark" aria-hidden="true"></span>';
    close.addEventListener('click', () => {
      dock.setListShown(false);
      this.syncAuthoringButtons();
    });
    const actions = document.createElement('div');
    actions.className = 'h-explorer-tool-panel-actions';
    const own = document.createElement('span');
    own.className = 'h-explorer-tool-panel-extra';
    own.append(...(definition.actions?.call(this) || []));
    actions.append(own, close);
    header.append(this._dockedIcon, heading, actions);
    this._dockedHeading = heading;
    this._dockedActions = own;

    const body = document.createElement('div');
    body.className = 'h-explorer-pinned-tool-body';
    body.append(definition.build.call(this));
    panel.append(header, body);

    dock.listElement.replaceChildren(panel);
    this.dockedList = id;
    this._dockedListBody = body;
    applyI18n(panel);
    dock.setListShown(true);
  }

  /**
   * Switch the Filters, Entities, Sources, Favorites, History and Workspace lists between docked and popup
   * (Explorer configuration): the list open in the other mode is closed.
   *
   * @returns {void}
   */
  applyListMode() {
    if (this.application.isListsDocked?.()) {
      if (DOCKED_LISTS[this.activeTool]) this.closeToolPanel();
    } else {
      this.application.authoringDock?.setListShown(false);
    }
    this.syncAuthoringButtons();
  }

  /**
   * Reflect the authoring pane and the docked list on the left rail: Search is
   * selected while the editor is shown, a list button while its list is docked and
   * shown. A Filter Form covering the West pane deselects both.
   *
   * @returns {void}
   */
  syncAuthoringButtons() {
    const app = this.application;
    const covered = app.authoringDock?.isFormCover?.() === true;
    this.leftRail?.setActive('search', app.isQuerySourceEditorVisible?.() === true && !covered);
    const docked = app.isListsDocked?.() === true;
    for (const id of Object.keys(DOCKED_LISTS)) {
      const active = docked
        ? this.dockedList === id && app.authoringDock?.isListShown() === true
        : this.activeTool === id;
      this.leftRail?.setActive(id, active);
    }
  }

  /**
   * Pin a tool's content into a cardinal region. Reusable for Record View/East.
   *
   * @param {object} options Panel definition.
   * @param {string} options.id Unique panel id.
   * @param {string} options.title Panel title.
   * @param {HTMLElement} options.content Panel content element.
   * @param {string} options.region LayoutManager region to assign the panel to.
   * @param {Function|null} [options.onHelp] Optional help handler shown as a panel action.
   * @returns {boolean} True when the panel was pinned.
   */
  pinPanel({ id, title, content, region, onHelp = null }) {
    const key = String(id);
    if (!(content instanceof HTMLElement) || this.isPanelPinned(key)) return false;

    const panel = this._createPinnedPanel({ id: key, title, content, onHelp });
    const slotId = `__pinned-panel-${key}`;
    const slot = this.application.layout.createSlot(slotId, 'pinned-tool');
    slot.classList.add('h-explorer-pinned-slot');
    slot.dataset.transient = 'true';
    slot.replaceChildren(panel);
    this.application.layout.assignModule(slotId, region);
    this.pinnedPanels.set(key, { id: key, title, content, region, panel, slotId, onHelp });

    this.closeToolPanel();
    this.leftRail?.setActive(key, true);
    content.querySelector('input, textarea, button, select')?.focus();
    return true;
  }

  /**
   * Unpin a previously pinned panel, removing its layout slot.
   *
   * Re-opens the search flyout when the search panel is unpinned, since the
   * left rail's search button otherwise has nothing left to activate.
   *
   * @param {string} id Panel id, as passed to {@link ExplorerControlPanel#pinPanel}.
   * @returns {boolean} True when a pinned panel existed and was removed.
   */
  unpinPanel(id) {
    const key = String(id);
    const entry = this.pinnedPanels.get(key);
    if (!entry) return false;

    // Preserve the live widget while its temporary layout slot is removed.
    entry.content.remove();
    this.application.layout.removeSlot(entry.slotId);
    this.pinnedPanels.delete(key);

    if (key === 'search') {
      this.openSearch(this.leftRail?.getButtonElement('search'));
    }
    return true;
  }

  /**
   * Show a pinned panel's layout slot.
   *
   * @param {string} id Panel id, as passed to {@link ExplorerControlPanel#pinPanel}.
   * @returns {boolean} True when the panel was found and shown.
   */
  showPinnedPanel(id) {
    const entry = this.pinnedPanels.get(String(id));
    return entry ? this.application.layout.showModule(entry.slotId) : false;
  }

  /**
   * Hide a pinned panel's layout slot and deactivate its rail button.
   *
   * @param {string} id Panel id, as passed to {@link ExplorerControlPanel#pinPanel}.
   * @returns {boolean} True when the panel was found and hidden.
   */
  hidePinnedPanel(id) {
    const key = String(id);
    const entry = this.pinnedPanels.get(key);
    if (!entry) return false;
    const hidden = this.application.layout.hideModule(entry.slotId);
    if (hidden) this.leftRail?.setActive(key, false);
    return hidden;
  }

  /**
   * Whether a panel is currently pinned.
   *
   * @param {string} id Panel id, as passed to {@link ExplorerControlPanel#pinPanel}.
   * @returns {boolean} True when the panel is pinned.
   */
  isPanelPinned(id) {
    return this.pinnedPanels.has(String(id));
  }

  /**
   * Refreshes right-rail toggle state from LayoutManager.
   */
  refreshPresentationState() {
    this._syncPresentationButtons();
  }

  /**
   * Opens Explorer user help over the Explorer root.
   */
  openHelp() {
    this.closeToolPanel();
    this.helpOverlay ||= new InlineHelp({
      parent: this.application.container,
      moduleName: 'explorer'
    });
    this.helpOverlay.open();
  }

  /**
   * Opens the Explorer configuration dialog (toolbar position/size, module-to-region layout).
   */
  openConfiguration() {
    this.closeToolPanel();
    // the tools of its footer are in the Options menu (2026-11-20)
    new ExplorerConfigurationDialog({
      // the saved value: the simplified interface overrides some of it only when applied
      value: this.application.uiConfigSaved || this.application.uiConfigValue,
      // record types of the default fields (plan 43)
      loadDbDefs: () => this.application._ensureDbDefs(),
      onSave: (value) => this.application.applyUiConfig(value)
    }).open();
  }

  /**
   * Opens the Base style settings of Explorer (Options menu, 2026-11-20): colours and fonts of
   * the Explorer UI and its modules, saved with the configuration (`baseStyle`; Explorer reloads).
   *
   * @returns {Promise<void>}
   */
  async openBaseStyle() {
    this.closeToolPanel();
    try {
      const { ExplorerBaseStyleDialog } = await import('./config/ExplorerBaseStyleDialog.js');
      const saved = () => this.application.uiConfigSaved || this.application.uiConfigValue;
      new ExplorerBaseStyleDialog({
        value: saved()?.baseStyle || {},
        onSave: (baseStyle) => this.application.applyUiConfig({ ...saved(), baseStyle })
      }).open();
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /**
   * Opens or closes the Options menu at the Options button of the right rail (Vertical /
   * Horizontal toolbar): the same menu as the gear of the "In panes" toolbar (2026-11-20).
   *
   * @returns {void}
   */
  toggleOptionsMenu() {
    const anchor = this.rightRail?.getButtonElement('options');
    if (!anchor) {
      this.openConfiguration();
      return;
    }
    this.optionsPopup ||= new ExplorerOptionsPopup(this.application);
    this.optionsPopup.toggle(anchor);
  }

  /**
   * Applies a toolbar position/size configuration to both rails. In panes: the size
   * applies to the left rail and the tabs of collapsed panes (ExplorerPaneToolbar).
   *
   * @param {{position?: 'vertical'|'horizontal'|'panes', buttonSize?: string}} [config] Toolbar configuration.
   * @returns {void}
   */
  applyToolbarConfig({ position = 'vertical', buttonSize = 'large-caption' } = {}) {
    const panes = position === 'panes';
    this._toolbarPosition = position;
    this.application.container?.classList.toggle('h-toolbar-horizontal', position === 'horizontal');
    this.leftRail?.setViewMode(buttonSize);
    this.rightRail?.setViewMode(buttonSize);
    this.application.paneToolbar?.setButtonSize(buttonSize);
    this.application.paneToolbar?.setActive(panes);
  }

  /**
   * Orders the module buttons as the layout: pane by pane (north, west, center,
   * east, south), and within a pane in the configured order; presentations and
   * tools each keep their own group. Buttons of modules in Unused are hidden (and
   * the separator of a group left empty). The buttons are moved, not rebuilt, so
   * their pressed state stays.
   *
   * @param {object} [config] Explorer configuration; see `ExplorerUiConfig`.
   * @returns {void}
   */
  applyModuleOrder(config) {
    const ordered = moduleTypesInOrder(config);
    for (const group of ['presentations', 'tools']) {
      const buttons = MODULE_TYPES
        .map((type) => this.rightRail?.getButtonElement(type))
        .filter((button) => button?.dataset.group === group);
      if (!buttons.length) continue;
      const parent = buttons[0].parentElement;
      // the node after the group's last button (the separator before the next group)
      const marker = [...parent.children].findLast((node) => buttons.includes(node)).nextSibling;
      const rank = (button) => {
        const index = ordered.indexOf(button.dataset.tool);
        return index < 0 ? ordered.length : index;
      };
      for (const button of [...buttons].sort((a, b) => rank(a) - rank(b))) {
        button.hidden = !isModuleUsed(config, button.dataset.tool);
        parent.insertBefore(button, marker);
      }
      const separator = parent.querySelector(`.h-explorer-rail-separator[data-group="${group}"]`);
      if (separator) separator.hidden = buttons.every((button) => button.hidden);
    }
  }

  /**
   * Mirrors the right rail's view-mode toggle onto the left rail while the toolbar is horizontal,
   * since only the right rail's toggle remains visible there.
   *
   * @private
   * @param {string} mode View-mode id; see `ExplorerRail`'s `VIEW_MODES`.
   * @returns {void}
   */
  _onRightViewModeChange(mode) {
    if (this._toolbarPosition === 'horizontal') {
      this.leftRail?.setViewMode(mode);
    }
  }

  /**
   * Removes rails, flyout and global listeners.
   */
  destroy() {
    document.removeEventListener('pointerdown', this._onDocumentPointerDown, true);
    window.removeEventListener('blur', this._onWindowBlur);
    this.helpOverlay?.close();
    this.filterHelpOverlay?.close();
    this.leftRail?.destroy();
    this.rightRail?.destroy();
    for (const entry of this.pinnedPanels.values()) {
      entry.panel.remove();
    }
    this.pinnedPanels.clear();
    this.flyout?.remove();
  }

  /**
   * Build the shared ephemeral flyout (title, help/pin/close actions, body) and mount it.
   *
   * @private
   * @param {HTMLElement} parent Explorer root element.
   * @returns {void}
   */
  _buildFlyout(parent) {
    this.flyout = document.createElement('section');
    this.flyout.className = 'h-explorer-tool-panel';
    this.flyout.hidden = true;
    this.flyout.setAttribute('role', 'dialog');

    const header = document.createElement('div');
    header.className = 'h-toolbar h-explorer-tool-panel-header';
    this.flyoutHeader = header;

    this.flyoutTitle = document.createElement('strong');
    this.flyoutTitle.className = 'h-i18n';

    const help = document.createElement('button');
    help.type = 'button';
    help.className = 'heurist-icon-button h-explorer-tool-panel-help';
    help.hidden = true;
    help.setAttribute('aria-label', $HR('Help'));
    help.title = $HR('Help');
    help.innerHTML = '<span class="fa-solid fa-circle-question" aria-hidden="true"></span>';
    help.addEventListener('click', () => this._helpHandler?.());
    this.flyoutHelp = help;

    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'heurist-icon-button h-explorer-tool-panel-pin';
    pin.hidden = true;
    pin.setAttribute('aria-label', $HR('Pin'));
    pin.title = $HR('Pin');
    pin.innerHTML = '<span class="fa-solid fa-thumbtack" aria-hidden="true"></span>';
    pin.addEventListener('click', () => this._pinHandler?.());
    this.flyoutPin = pin;

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'heurist-icon-button h-explorer-tool-panel-close';
    close.setAttribute('aria-label', $HR('Close'));
    close.innerHTML = '<span class="fa-solid fa-xmark" aria-hidden="true"></span>';
    close.addEventListener('click', () => this.closeToolPanel());

    // buttons of one list (Query Sources: Add, manager; plan 21a)
    this.flyoutExtra = document.createElement('span');
    this.flyoutExtra.className = 'h-explorer-tool-panel-extra';

    const actions = document.createElement('div');
    actions.className = 'h-explorer-tool-panel-actions';
    actions.append(this.flyoutExtra, help, pin, close);

    this.flyoutIcon = headerIcon('');
    header.append(this.flyoutIcon, this.flyoutTitle, actions);

    this.flyoutBody = document.createElement('div');
    this.flyoutBody.className = 'h-explorer-tool-panel-body';
    this.flyout.append(header, this.flyoutBody);
    this.flyout.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !this.flyout.contains(document.activeElement)) return;
      event.preventDefault();
      const activeButton = this.leftRail?.getButtonElement(this.activeTool);
      this.closeToolPanel();
      activeButton?.focus();
    });
    parent.append(this.flyout);
  }

  /**
   * Dispatch a left-rail toolselect event to the matching panel/action.
   *
   * @private
   * @param {string} id Left-rail button id.
   * @returns {void}
   */
  _handleLeftTool(id) {
    // Add record: the Add record dialog, then the record editor (no pane to open)
    if (id === 'add-record') {
      void this._addRecord();
      return;
    }
    // docked lists reopen the search pane themselves (_toggleDockedList)
    if (!(this.application.isListsDocked?.() === true && DOCKED_LISTS[id])) this._reopenSearchPane();
    switch (id) {
      case 'search':
        this.openSearch(this.leftRail?.getButtonElement('search'));
        break;

      case 'favorites':
        this.openFavorites(this.leftRail?.getButtonElement('favorites'));
        break;

      case 'history':
        this.openHistory(this.leftRail?.getButtonElement('history'));
        break;

      case 'workspace':
        this.openWorkspace(this.leftRail?.getButtonElement('workspace'));
        break;

      case 'saved-filters':
        this.openSavedFilters(this.leftRail?.getButtonElement('saved-filters'));
        break;

      case 'record-types':
        this.openRecordTypes(this.leftRail?.getButtonElement('record-types'));
        break;

      case 'query-sources':
        this.openQuerySources(this.leftRail?.getButtonElement('query-sources'));
        break;

      case 'subsets':
        this._showPlaceholder(id, 'Subsets');
        break;

      case 'filter-builder':
        this.openSearch(this.leftRail?.getButtonElement('filter-builder'));
        break;

      case 'manage-filters':
        this._showPlaceholder(id, 'Manage Filters');
        break;

      case 'manage-query-sources':
        this._showPlaceholder(id, 'Manage Query Sources');
        break;

      default:
        break;
    }
  }

  /**
   * Dispatch a right-rail toolselect event: toggle a module (presentation or
   * tool, both placed in panes), or open Help / the configuration.
   *
   * @private
   * @param {string} id Right-rail button id.
   * @returns {Promise<void>}
   */
  async _handleRightTool(id) {
    if (MODULE_TYPES.includes(id)) {
      await this.application.togglePresentation(id);
      this._syncPresentationButtons();
      return;
    }

    if (id === 'help') {
      this.openHelp();
      return;
    }

    if (id === 'options') {
      this.toggleOptionsMenu();
    }
  }

  /**
   * Add record of the left rail: type, owner and visibility in the Add record dialog
   * (the last added type first), then the record editor.
   *
   * @private
   * @returns {Promise<void>}
   */
  async _addRecord() {
    try {
      if (!this.application.canEditRecords()) throw new Error($HR('Record editor is not available'));
      await this.application.addRecord(null);
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /**
   * Open the temporary "Test edit form" dialog (plan 14a, lazy chunk; Options menu since 2026-10-25).
   *
   * @returns {Promise<void>}
   */
  async openEditFormTest() {
    try {
      const { EditFormTestTool } = await import('../dev/EditFormTestTool.js');
      const recordEditing = this.application.recordEditing;
      await new EditFormTestTool({ services: () => recordEditing?.formServices?.() }).open();
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /**
   * Open the temporary "Test module configuration" dialog (plan 29 §13, lazy chunk).
   *
   * @returns {Promise<void>}
   */
  async openModuleConfigurationTest() {
    try {
      const { ModuleConfigurationTestTool } = await import('../dev/ModuleConfigurationTestTool.js');
      const recordEditing = this.application.recordEditing;
      const config = this.application.config || {};
      await new ModuleConfigurationTestTool({
        services: () => recordEditing?.formServices?.(),
        baseUrl: config.baseUrl,
        database: config.database
      }).open();
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /**
   * Show a "not implemented yet" placeholder panel for a left-rail button.
   *
   * @private
   * @param {string} id Left-rail button id.
   * @param {string} title Panel title.
   * @returns {void}
   */
  _showPlaceholder(id, title) {
    if (this._toggleIfActive(id)) {
      return;
    }

    this._setActiveTool(id);
    const message = document.createElement('p');
    message.className = 'h-explorer-panel-placeholder h-i18n';
    message.textContent = 'Not implemented yet';
    this._showToolPanel(title, message, this.leftRail?.getButtonElement(id));
  }

  /**
   * Build the Favorites panel content, grouped by reference type.
   *
   * @private
   * @returns {HTMLElement} The generated panel element.
   */
  _buildFavoritesPanel() {
    const panel = document.createElement('div');
    panel.className = 'h-explorer-source-panel';
    const entries = this.application.favorites?.list?.() || [];
    if (!entries.length) {
      panel.append(this._emptyMessage('No favorites'));
      return panel;
    }
    const sections = [
      { title: 'Saved Filters', type: 'filter', icon: 'fa-solid fa-filter' },
      { title: 'Record Types', type: 'recordtype', icon: null },
      { title: 'Sources', type: 'source', icon: 'fa-solid fa-filter' }
    ];
    for (const section of sections) {
      const sectionEntries = entries.filter((entry) => entry.reference?.type === section.type);
      if (!sectionEntries.length) continue;
      panel.append(this._sectionTitle(section.title));
      const list = document.createElement('div');
      list.className = 'h-explorer-source-list';
      for (const entry of sectionEntries) {
        const currentRecordType = section.type === 'recordtype'
          ? this.application.recordTypes?.get?.(entry.reference.id)
          : null;
        const displayEntry = currentRecordType
          ? { ...entry, title: currentRecordType.title }
          : entry;
        list.append(this._sourceRow(displayEntry, {
          icon: section.icon,
          iconUrl: section.type === 'recordtype'
            ? this.application.recordTypes?.iconUrl(entry.reference.id)
            : null,
          activate: async () => {
            try {
              const activated = await this.application.activateFavorite(entry);
              if (activated) this.closeToolPanel();
            } catch (error) {
              HMsg.showMsgErr(error?.message || String(error));
            }
          },
          remove: () => this.application.toggleFavorite(entry.reference, entry.title)
        }));
      }
      panel.append(list);
    }
    return panel;
  }

  /**
   * Build the Record Types panel content, including sort/group controls.
   *
   * @private
   * @returns {HTMLElement} The generated panel element.
   */
  _buildRecordTypesPanel() {
    const panel = document.createElement('div');
    panel.className = 'h-explorer-source-panel h-explorer-record-types';

    const controls = document.createElement('div');
    controls.className = 'h-explorer-record-type-controls';
    const caption = document.createElement('span');
    caption.className = 'h-muted h-i18n';
    caption.textContent = 'Sort by';
    controls.append(caption);

    for (const [value, label] of [['usage', 'Usage'], ['name', 'Name']]) {
      const option = document.createElement('label');
      option.className = 'h-explorer-record-type-option';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'h-explorer-record-type-sort';
      input.value = value;
      input.checked = this._recordTypeView.sort === value;
      input.addEventListener('change', () => {
        if (!input.checked) return;
        this._recordTypeView.sort = value;
        render();
      });
      const text = document.createElement('span');
      text.className = 'h-i18n';
      text.textContent = label;
      option.append(input, text);
      controls.append(option);
    }

    const groupOption = document.createElement('label');
    groupOption.className = 'h-explorer-record-type-option h-explorer-record-type-groups';
    const groupInput = document.createElement('input');
    groupInput.type = 'checkbox';
    groupInput.checked = this._recordTypeView.groups;
    const groupText = document.createElement('span');
    groupText.className = 'h-i18n';
    groupText.textContent = 'Groups';
    groupOption.append(groupInput, groupText);
    controls.append(groupOption);

    const body = document.createElement('div');
    body.className = 'h-explorer-record-type-list';
    const render = () => this._renderRecordTypeRows(body);
    groupInput.addEventListener('change', () => {
      this._recordTypeView.groups = groupInput.checked;
      render();
    });
    panel.append(controls, body);
    render();
    return panel;
  }

  /**
   * Render the Record Types list body, flat or grouped per `_recordTypeView`.
   *
   * @private
   * @param {HTMLElement} body List container to render into.
   * @returns {void}
   */
  _renderRecordTypeRows(body) {
    body.replaceChildren();
    const items = this.application.getRecordTypes({ sort: this._recordTypeView.sort });
    if (!items.length) {
      body.append(this._emptyMessage('No record types'));
      return;
    }
    if (!this._recordTypeView.groups) {
      const list = document.createElement('div');
      list.className = 'h-explorer-source-list';
      for (const item of items) list.append(this._recordTypeRow(item));
      body.append(list);
      return;
    }

    for (const group of this.application.recordTypes?.groups?.() || []) {
      const members = items.filter((item) => item.groupId === group.id);
      if (!members.length) continue;
      body.append(this._sectionTitle(group.name));
      const list = document.createElement('div');
      list.className = 'h-explorer-source-list';
      for (const item of members) list.append(this._recordTypeRow(item));
      body.append(list);
    }
  }

  /**
   * Build one Record Types list row: favorite toggle, icon, title, and usage count.
   *
   * @private
   * @param {object} item Record type entry; see `RecordTypeManager#list`.
   * @returns {HTMLElement} The generated row element.
   */
  _recordTypeRow(item) {
    const reference = { type: 'recordtype', id: item.id };
    const favorite = this.application.favorites?.has?.(reference) === true;
    const row = document.createElement('div');
    row.className = 'h-explorer-source-row h-explorer-record-type-row';

    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'heurist-icon-button h-explorer-filter-favorite';
    star.title = $HR(favorite ? 'Remove from favorites' : 'Add to favorites');
    star.setAttribute('aria-label', star.title);
    star.setAttribute('aria-pressed', String(favorite));
    star.innerHTML = `<span class="${favorite ? 'fa-solid fa-star' : 'fa-regular fa-star'}" aria-hidden="true"></span>`;
    star.addEventListener('click', () => this.application.toggleFavorite(reference, item.title));

    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'h-explorer-source-select';
    select.title = item.title;
    if (item.iconUrl) {
      const icon = document.createElement('img');
      icon.className = 'h-explorer-record-type-icon';
      icon.src = item.iconUrl;
      icon.alt = '';
      icon.width = 18;
      icon.height = 18;
      icon.addEventListener('error', () => { icon.hidden = true; }, { once: true });
      select.append(icon);
    }
    const title = document.createElement('span');
    title.className = 'h-explorer-source-title';
    title.textContent = item.title;
    const count = document.createElement('span');
    count.className = 'h-explorer-source-meta h-explorer-record-type-count';
    count.textContent = String(item.count);
    select.append(title, count);
    select.addEventListener('click', () => void this._activateRecordType(item.id));
    row.append(star, select);
    return row;
  }

  /**
   * Activate a record type's datasource, closing the tool panel on success.
   *
   * @private
   * @param {number|string} id Record type id.
   * @returns {Promise<void>}
   */
  async _activateRecordType(id) {
    await this._activateFromList(() => this.application.activateRecordType(id));
  }

  /**
   * Build the Query Sources panel content: the chosen workspace (plan 21b), by default all sources with a search box.
   *
   * @private
   * @returns {HTMLElement} The generated panel element.
   */
  _buildQuerySourcesPanel() {
    const key = this.application.workspaces?.currentKey || ALL_SOURCES;
    if (key !== ALL_SOURCES) return this._buildSavedWorkspacePanel(key);
    const panel = document.createElement('div');
    panel.className = 'h-explorer-source-panel h-explorer-query-sources';
    const view = this._querySourceView;
    this._sourceFilter(panel, {
      items: this.application.getQuerySources().map((source) => ({ ...source, key: `source:${source.id}` })),
      mode: 'list',
      group: true,
      sort: true,
      search: true,
      collapsed: this._collapsedOwners.sources,
      ...searchView(view)
    });
    return panel;
  }

  /**
   * The list of a saved workspace: its query sources in its order and presentation.
   *
   * @private
   * @param {string} key Workspace id.
   * @returns {HTMLElement} The generated panel element.
   */
  _buildSavedWorkspacePanel(key) {
    const panel = document.createElement('div');
    panel.className = 'h-explorer-source-panel h-explorer-query-sources';
    const { mode, group, search, tree } = this.application.workspaces.get(key).settings;
    const items = this.application.workspaces.items(key);
    if (this._workspaceView?.key !== key) this._workspaceView = { key, text: '', kinds: [], collapsed: new Set() };
    const view = this._workspaceView;
    this._sourceFilter(panel, {
      items,
      mode,
      tree,
      group,
      search: search && items.length > WORKSPACE_SEARCH_MIN,
      collapsed: view.collapsed,
      ...searchView(view)
    });
    return panel;
  }

  /** @private HFilter over query sources that Explorer runs itself (rows with star, marks and pen). */
  _sourceFilter(panel, options) {
    const host = document.createElement('div');
    host.className = 'h-explorer-source-filter';
    panel.append(host);
    return new HFilter().attach(host, {
      showAlways: true,
      emptyText: 'No query sources',
      searchPlaceholder: 'Search sources',
      owners: this.application.userGroups?.data || null,
      renderItem: (item) => this._querySourceRow(item),
      onSelect: (item) => this._activateQuerySource(item.id),
      ...options
    }).render();
  }

  /**
   * The list of workspaces (plan 21b): All Query Sources, Selected, then the saved ones by owner.
   *
   * @private
   * @returns {HTMLElement} The generated panel element.
   */
  _buildWorkspaceChooser() {
    const app = this.application;
    const panel = document.createElement('div');
    panel.className = 'h-explorer-source-panel h-explorer-workspaces';
    const current = this._chooserFromSelected ? 'selected' : app.workspaces?.currentKey || ALL_SOURCES;
    const row = (key, title, choose, tools = []) => {
      const element = this._sourceRow({ key, title }, { icon: false, activate: choose });
      element.classList.add('h-explorer-workspace-row');
      if (key === current) {
        element.classList.add('is-current');
        element.querySelector('.h-explorer-source-select')?.setAttribute('aria-current', 'true');
      }
      element.append(...tools);
      return element;
    };
    const list = (rows) => {
      const element = document.createElement('div');
      element.className = 'h-explorer-source-list';
      element.append(...rows);
      return element;
    };
    const count = app.workspace?.list?.().length || 0;
    panel.append(list([
      row(ALL_SOURCES, $HR('All Query Sources'), () => this._chooseWorkspace(ALL_SOURCES)),
      row('selected', `${$HR('Selected')} (${count})`, () => this._showSourcesList('workspace'))
    ]));
    const saved = app.workspaces?.list() || [];
    if (!saved.length) {
      if (app.workspaces?.available) panel.append(this._emptyMessage('No saved workspaces'));
      return panel;
    }
    const workspaceRow = (workspace) => row(String(workspace.id), workspace.title,
      () => this._chooseWorkspace(String(workspace.id)), [
        this._headerButton('fa-copy', 'Copy to Selected: add its Query Sources to Map and Timeline as hidden layers',
          () => void app.copyWorkspaceToSelected(workspace.id)),
        ...(app.canEditWorkspace?.(workspace.id) === true
          ? [this._headerButton('fa-pen', 'Edit workspace', () => void app.openWorkspaceEditor(workspace.id))] : [])
      ]);
    const sections = app.workspaces.sections();
    const rows = list(sections ? [] : saved.map(workspaceRow));
    if (sections) {
      this._appendSections(rows, sections, this._collapsedOwners.workspaces, (workspace, section) => {
        const element = workspaceRow(workspace);
        if (section.key === OTHER_USERS && workspace.ownerName) {
          const owner = document.createElement('span');
          owner.className = 'h-explorer-workspace-owner';
          owner.textContent = workspace.ownerName;
          owner.title = workspace.ownerName;
          element.querySelector('.h-explorer-source-select')?.append(owner);
        }
        return element;
      });
    }
    rows.classList.add('h-explorer-saved-workspaces');
    panel.append(rows);
    return panel;
  }

  /** @private Choose a workspace of the list: its query sources are shown, its active one runs. */
  async _chooseWorkspace(key) {
    this.application.workspaces?.setCurrent(key);
    this._showSourcesList('query-sources');
    await this.application.chooseWorkspace?.(key);
  }

  /**
   * Choose a saved workspace; the open Query Sources panel shows it (a workspace just saved).
   *
   * @param {number|string} id
   * @returns {void}
   */
  showWorkspace(id) {
    this.application.workspaces?.setCurrent(id);
    if (this._sourcesListId()) this._showSourcesList('query-sources');
  }

  /** @private The open one of the two lists of query sources: 'query-sources', 'workspace' (Selected) or null. */
  _sourcesListId() {
    const id = this.application.isListsDocked?.() === true
      ? (this.application.authoringDock?.isListShown?.() ? this.dockedList : null)
      : this.activeTool;
    return SOURCES_LISTS.includes(id) ? id : null;
  }

  /** @private Switch to the list of workspaces; it remembers whether it replaces "Selected", to mark it and to go back. */
  _startWorkspaceChooser() {
    const shown = this._sourcesListId() === 'workspace';
    if (!(shown && this._workspaceChooser)) this._chooserFromSelected = shown;
    this._workspaceChooser = true;
  }

  /** @private Show the list of workspaces in place of the open list: always the list of the Workspace button. */
  _showWorkspaceChooser() {
    this._startWorkspaceChooser();
    this._showSourcesList('workspace', { chooser: true });
  }

  /** @private Change the open panel to one of the two lists of query sources (or the list of workspaces), in its place. */
  _showSourcesList(id, { chooser = false } = {}) {
    this._workspaceChooser = chooser;
    if (this.application.isListsDocked?.() === true) {
      this._showDockedList(id, { chooser });
      this.syncAuthoringButtons();
      return;
    }
    if (this.activeTool !== id) this._setActiveTool(id);
    this.refreshNavigationLists();
  }

  /** @private The icon before the title of a list: the one of its toolbar button, '' for another tool. */
  _listIcon(id) {
    if (!DOCKED_LISTS[id]) return '';
    return toolIcon(SOURCES_LISTS.includes(id) && this._workspaceChooser ? 'workspace' : id);
  }

  /** @private Title of the query sources panel: the chosen workspace. */
  _sourcesTitle(id) {
    if (this._workspaceChooser) return $HR('Workspaces');
    if (id === 'workspace') return $HR('Selected');
    const workspaces = this.application.workspaces;
    return workspaces?.get(workspaces.currentKey)?.title || $HR('Query Sources');
  }

  /**
   * One Query Source row: favorite star, title with its marks, edit.
   *
   * @private
   * @param {{id: number, title: string, parametrized?: boolean, hasRules?: boolean}} source List item.
   * @param {object} [options]
   * @param {Function} [options.activate] Run it (default: the Query Source as stored).
   * @param {Function|null} [options.remove] A cross after the pen: take it off "Selected".
   * @returns {HTMLElement} The row.
   */
  _querySourceRow(source, { activate = () => this._activateQuerySource(source.id), remove = null } = {}) {
    const reference = { type: 'source', id: source.id };
    const favorite = this.application.favorites?.has?.(reference) === true;
    const row = document.createElement('div');
    row.className = 'h-explorer-source-row h-explorer-query-source-row';
    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'heurist-icon-button h-explorer-filter-favorite';
    star.title = $HR(favorite ? 'Remove from favorites' : 'Add to favorites');
    star.setAttribute('aria-label', star.title);
    star.setAttribute('aria-pressed', String(favorite));
    star.innerHTML = `<span class="${favorite ? 'fa-solid fa-star' : 'fa-regular fa-star'}" aria-hidden="true"></span>`;
    star.addEventListener('click', () => this.application.toggleFavorite(reference, source.title));
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'h-explorer-source-select';
    select.title = source.title;
    const title = document.createElement('span');
    title.className = 'h-explorer-source-title';
    title.textContent = source.title;
    select.append(title, this._sourceMarks(source));
    select.addEventListener('click', () => void activate());
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'heurist-icon-button h-explorer-filter-edit';
    edit.title = $HR('Edit Query Source');
    edit.setAttribute('aria-label', edit.title);
    edit.innerHTML = '<span class="fa-solid fa-pen" aria-hidden="true"></span>';
    edit.addEventListener('click', () => void this._editQuerySource(source.id));
    row.append(star, select);
    if (this.application.canEditRecordType?.('RT_QUERY_SOURCE') === true) row.append(edit);
    if (remove) {
      const cross = this._headerButton('fa-xmark', 'Remove from Selected', remove);
      cross.classList.add('h-explorer-filter-edit');
      row.append(cross);
    }
    return row;
  }

  /**
   * Icons after a filter/source title: expansion rules, parameters (Filter Form).
   *
   * @private
   * @param {{parametrized?: boolean, kind?: string, hasRules?: boolean}} item List item.
   * @returns {HTMLElement} The marks (empty when neither applies).
   */
  _sourceMarks(item) {
    const marks = document.createElement('span');
    marks.className = 'h-explorer-source-marks';
    const mark = (icon, text) => {
      const element = document.createElement('span');
      element.className = `fa-solid ${icon}`;
      element.title = $HR(text);
      element.setAttribute('role', 'img');
      element.setAttribute('aria-label', element.title);
      marks.append(element);
    };
    if (item.hasRules) mark('fa-hexagon-nodes', 'Has expansion rules');
    if (item.parametrized || item.kind === 'parametrized') mark('fa-sliders', 'Parameterized: opens a Filter Form');
    return marks;
  }

  /**
   * Append items grouped by owner (user/group) as collapsible sections: the
   * current user first, then their groups by name, Website filters, Everyone.
   * A collapsed section stays collapsed while the panel is rebuilt; a search
   * opens every section that has matches.
   *
   * @private
   * @param {HTMLElement} list List container.
   * @param {Array<{ownerGroupId: number|null}>} items Items to show.
   * @param {'filters'|'sources'} kind Which list (keeps its own collapsed state).
   * @param {Function} renderRow `item → HTMLElement`.
   * @returns {void}
   */
  _appendOwnerSections(list, items, kind, renderRow) {
    const searching = Boolean(String((kind === 'filters' ? this._savedFilterView : this._querySourceView).text || '').trim());
    this._appendSections(list, ownerSections(items, this.application.userGroups?.data || null), this._collapsedOwners[kind],
      renderRow, searching);
  }

  /**
   * Append collapsible sections with their rows.
   *
   * @private
   * @param {HTMLElement} list List container.
   * @param {Array<{key: string, label: string, items: Array<object>}>} sections
   * @param {Set<string>} collapsed Keys of the collapsed sections, kept up to date.
   * @param {Function} renderRow `(item, section) → HTMLElement`.
   * @param {boolean} [searching=false] All sections open, their state is not kept.
   * @returns {void}
   */
  _appendSections(list, sections, collapsed, renderRow, searching = false) {
    for (const section of sections) {
      const details = document.createElement('details');
      details.className = 'h-explorer-owner-section';
      details.open = searching || !collapsed.has(section.key);
      const summary = document.createElement('summary');
      summary.className = 'h-explorer-owner-summary';
      const name = document.createElement('span');
      name.className = 'h-explorer-owner-name';
      name.textContent = section.label;
      const count = document.createElement('span');
      count.className = 'h-explorer-owner-count';
      count.textContent = String(section.items.length);
      summary.append(name, count);
      details.append(summary, ...section.items.map((item) => renderRow(item, section)));
      details.addEventListener('toggle', () => {
        if (searching) return;
        if (details.open) collapsed.delete(section.key);
        else collapsed.add(section.key);
      });
      list.append(details);
    }
  }

  /**
   * Activate a query source's datasource, closing the tool panel on success.
   *
   * @private
   * @param {number|string} id Source record id.
   * @returns {Promise<void>}
   */
  async _activateQuerySource(id) {
    await this._activateFromList(() => this.application.activateQuerySource(id));
  }


  /**
   * The pen of a Query Source: the Quick editor (plan 21a); a save reloads the lists (`_recordSaved`).
   *
   * @private
   * @param {number} id Record id.
   * @returns {Promise<void>}
   */
  async _editQuerySource(id) {
    await this.application.quickEditQuerySource?.(id);
  }

  /** @private An icon button of a panel header or a row. */
  _headerButton(icon, title, run) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'heurist-icon-button';
    element.title = $HR(title);
    element.setAttribute('aria-label', element.title);
    element.innerHTML = `<span class="${icon.includes(' ') ? icon : `fa-solid ${icon}`}" aria-hidden="true"></span>`;
    element.addEventListener('click', run);
    return element;
  }

  /**
   * Header buttons of the Query Sources panel before Close. Add new Query Source (Quick editor; the new one is added to the
   * shown workspace); all sources: the manager (plan 21a); a saved workspace: edit; Selected: save as workspace and clear;
   * the list of workspaces: add and manager. Last the switch between the query sources and the workspaces (plan 21b).
   *
   * @private
   * @param {'query-sources'|'workspace'} id
   * @returns {HTMLElement[]}
   */
  _sourcesHeaderActions(id) {
    const app = this.application;
    const canEdit = app.canEditWorkspaces?.() === true;
    const key = app.workspaces?.currentKey || ALL_SOURCES;
    const buttons = [];
    const manager = (title, run) => this._headerButton('fa-table-list', title, () => {
      this.closeToolPanel();
      void run();
    });
    const canAdd = app.canEditRecordType?.('RT_QUERY_SOURCE') === true;
    const add = (addTo = null) => this._headerButton('fa-circle-plus', 'Add new Query Source', () => void app.quickEditQuerySource?.(0, { addTo }));
    if (this._workspaceChooser) {
      if (canEdit) {
        buttons.push(
          this._headerButton('fa-circle-plus', 'Add new workspace', () => void app.openWorkspaceEditor(0, { show: true })),
          manager('Workspace manager', () => app.manageWorkspaces())
        );
      }
    } else if (id === 'workspace') {
      if (canAdd) buttons.push(add('selected'));
      const filled = (app.workspace?.list?.() || []).length > 0;
      if (filled && canEdit) buttons.push(this._headerButton('fa-floppy-disk', 'Save as workspace', () => void app.saveSelectedAsWorkspace()));
      if (filled) buttons.push(this._headerButton('fa-eraser', 'Clear Selected', () => void app.clearSelectedSources()));
    } else if (key !== ALL_SOURCES) {
      const canChange = app.canEditWorkspace?.(key) === true;
      // without the right (Website filters of a group of others) it is only saved
      if (canAdd) buttons.push(add(canChange ? key : null));
      if (canChange) buttons.push(this._headerButton('fa-pen', 'Edit workspace', () => void app.openWorkspaceEditor(Number(key))));
    } else if (canAdd) {
      buttons.push(
        add(),
        manager('Query Source manager', () => app.manageQuerySources?.())
      );
    }
    // the icon of what it shows, as on the toolbar
    const [icon, title] = this._workspaceChooser ? [toolIcon('query-sources'), 'Query Sources'] : [toolIcon('workspace'), 'Workspace'];
    buttons.push(this._headerButton(icon, title, () => {
      if (this._workspaceChooser) this._showSourcesList(this._chooserFromSelected ? 'workspace' : 'query-sources');
      else this._showWorkspaceChooser();
    }));
    return buttons;
  }

  /**
   * Build the History panel content.
   *
   * @private
   * @returns {HTMLElement} The generated panel element.
   */
  _buildHistoryPanel() {
    const panel = document.createElement('div');
    panel.className = 'h-explorer-source-panel';

    const entries = this.application.history?.list?.() || [];
    if (!entries.length) {
      panel.append(this._emptyMessage('No history'));
      return panel;
    }
    const list = document.createElement('div');
    list.className = 'h-explorer-source-list';
    for (const entry of entries) {
      list.append(this._sourceRow(entry, {
        icon: 'fa-solid fa-clock-rotate-left',
        activate: async () => {
          await this.application.activateHistoryEntry(entry);
          this.closeToolPanel();
        }
      }));
    }
    panel.append(list);
    return panel;
  }

  /**
   * Build the content of "Selected", the per-browser workspace (shown on Map and Timeline): the same list as All Query
   * Sources, without sections by owner, with a cross in the rows.
   *
   * @private
   * @returns {HTMLElement} The generated panel element.
   */
  _buildWorkspacePanel() {
    if (this._workspaceChooser) return this._buildWorkspaceChooser();
    const app = this.application;
    const panel = document.createElement('div');
    panel.className = 'h-explorer-source-panel h-explorer-query-sources';
    const listed = new Map((app.getQuerySources?.() || []).map((source) => [Number(source.id), source]));
    const items = (app.workspace?.list?.() || []).map((entry) => {
      const reference = entry.dataSource?.reference || entry.reference;
      const id = reference?.type === 'source' ? Number(reference.id) : 0;
      return { title: entry.title, ...listed.get(id), key: entry.key, id, entry };
    });
    this._selectedView ??= { text: '', kinds: [] };
    this._sourceFilter(panel, {
      items,
      mode: 'list',
      search: items.length > WORKSPACE_SEARCH_MIN,
      emptyText: 'No workspace items',
      renderItem: ({ entry, ...item }) => {
        const activate = () => this._activateSelected(entry);
        const remove = () => app.removeDataSourceFromWorkspace(entry.key);
        // an older entry that is not a Query Source: only its title
        return item.id ? this._querySourceRow(item, { activate, remove })
          : this._sourceRow(entry, { icon: 'fa-regular fa-object-group', activate, remove, removeTitle: 'Remove from Selected' });
      },
      ...searchView(this._selectedView)
    });
    return panel;
  }

  /** @private Run an entry of "Selected" with its own presentation settings; the panel closes when it runs. */
  async _activateSelected(entry) {
    try {
      if (await this.application.activateWorkspaceEntry(entry)) this.closeToolPanel();
    } catch (error) {
      HMsg.showMsgErr(error?.message || String(error));
    }
  }

  /**
   * Build the Saved Filters panel content, including its search/group/type controls.
   *
   * @private
   * @returns {HTMLElement} The generated panel element.
   */
  _buildSavedFiltersPanel() {
    const panel = document.createElement('div');
    panel.className = 'h-explorer-source-panel h-explorer-saved-filters';

    const controls = document.createElement('div');
    controls.className = 'h-explorer-filter-controls';
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'h-input h-grow';
    search.placeholder = $HR('Search filters');
    search.value = this._savedFilterView.text;

    const type = document.createElement('select');
    type.className = 'h-select';
    type.setAttribute('aria-label', $HR('Filter type'));
    type.append(
      new Option($HR('All types'), ''),
      new Option($HR('Simple'), 'simple'),
      new Option($HR('Parametrized'), 'parametrized')
    );
    type.value = this._savedFilterView.type;
    controls.append(search, type);

    const list = document.createElement('div');
    list.className = 'h-explorer-source-list h-explorer-owner-list';
    const render = () => this._renderSavedFilterRows(list);
    search.addEventListener('input', () => {
      this._savedFilterView.text = search.value;
      render();
    });
    type.addEventListener('change', () => {
      this._savedFilterView.type = type.value;
      render();
    });
    // the built-in filters, apart from the saved ones: at the top, above the search (2026-10-14)
    const builtin = document.createElement('div');
    builtin.className = 'h-explorer-builtin-filters';
    builtin.append(...BUILTIN_FILTERS.map((item) => this._builtinFilterRow({ ...item, title: $HR(item.title) })));
    panel.append(builtin, controls, list);
    render();
    return panel;
  }

  /**
   * Render the Saved Filters list body per `_savedFilterView`'s search/group/type criteria.
   *
   * @private
   * @param {HTMLElement} list List container to render into.
   * @returns {void}
   */
  _renderSavedFilterRows(list) {
    list.replaceChildren();
    const filters = this.application.savedFilters?.list?.(this._savedFilterView) || [];
    if (!filters.length) {
      list.append(this._emptyMessage('No filters'));
      return;
    }

    this._appendOwnerSections(list, filters, 'filters', (filter) => this._savedFilterRow(filter));
  }

  /**
   * A built-in filter's row: title only (not a record: no favorite star, no edit). It
   * runs its query as a plain query DataSource.
   *
   * @private
   * @param {{title: string, query: string}} filter Built-in list item.
   * @returns {HTMLElement} The row.
   */
  _builtinFilterRow(filter) {
    const row = document.createElement('div');
    row.className = 'h-explorer-source-row h-explorer-saved-filter-row h-explorer-builtin-filter-row';
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'h-explorer-source-select';
    select.title = `${filter.title}: ${filter.query}`;
    const title = document.createElement('span');
    title.className = 'h-explorer-source-title';
    title.textContent = filter.title;
    select.append(title);
    select.addEventListener('click', () => void this._activateFromList(() => this.application.activateDataSource({
      reference: { type: 'query' },
      title: filter.title,
      request: { q: filter.query }
    })));
    row.append(select);
    return row;
  }

  /**
   * One Saved Filter row: favorite star, title with its marks, edit.
   *
   * @private
   * @param {{id: number, title: string, kind?: string, hasRules?: boolean}} filter List item.
   * @returns {HTMLElement} The row.
   */
  _savedFilterRow(filter) {
    const reference = { type: 'filter', id: filter.id };
    const favorite = this.application.favorites?.has?.(reference) === true;
    const row = document.createElement('div');
    row.className = 'h-explorer-source-row h-explorer-saved-filter-row';

    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'heurist-icon-button h-explorer-filter-favorite';
    star.title = $HR(favorite ? 'Remove from favorites' : 'Add to favorites');
    star.setAttribute('aria-label', star.title);
    star.setAttribute('aria-pressed', String(favorite));
    star.innerHTML = `<span class="${favorite ? 'fa-solid fa-star' : 'fa-regular fa-star'}" aria-hidden="true"></span>`;
    star.addEventListener('click', () => this.application.toggleFavorite(reference, filter.title));

    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'h-explorer-source-select';
    select.title = filter.title;
    const title = document.createElement('span');
    title.className = 'h-explorer-source-title';
    title.textContent = filter.title;
    select.append(title, this._sourceMarks(filter));
    select.addEventListener('click', () => void this._activateSavedFilter(filter.id));

    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'heurist-icon-button h-explorer-filter-edit';
    edit.title = $HR('Edit saved filter');
    edit.setAttribute('aria-label', edit.title);
    edit.innerHTML = '<span class="fa-solid fa-pen" aria-hidden="true"></span>';
    edit.addEventListener('click', () => void this._editSavedFilter(filter.id));
    row.append(star, select);
    if (this.application.canEditSavedFilters?.() === true) row.append(edit);
    return row;
  }

  /**
   * Activate a saved filter's datasource, closing the tool panel on success.
   *
   * @private
   * @param {number|string} id Saved filter record id.
   * @returns {Promise<void>}
   */
  async _activateSavedFilter(id) {
    await this._activateFromList(() => this.application.activateSavedFilter(id));
  }

  /** Close a navigation list immediately and clear stale results before activating. */
  async _activateFromList(activate) {
    this.closeToolPanel();
    try {
      await this.application.clearCurrentResult?.();
      await activate();
    } catch (error) {
      HMsg.showMsgErr(error?.message || String(error));
    }
  }

  /**
   * Open the host's Saved Filter editor for one filter.
   *
   * @private
   * @param {number|string} id Saved filter record id.
   * @returns {Promise<void>}
   */
  async _editSavedFilter(id) {
    try {
      await this.application.editSavedFilter(id);
    } catch (error) {
      HMsg.showMsgErr(error?.message || String(error));
    }
  }

  /**
   * Build one generic source-list row: icon, title, activate click, and optional remove button.
   *
   * @private
   * @param {object} entry Entry to render (favorite, history, or workspace entry).
   * @param {object} options Row options.
   * @param {string|null} [options.icon] FontAwesome class for the row icon, when `iconUrl` is absent.
   * @param {string|null} [options.iconUrl] Image URL for the row icon, overriding `icon`.
   * @param {Function} options.activate Called when the row is clicked.
   * @param {Function|null} [options.remove] When provided, shows a remove button that calls this.
   * @param {string} [options.removeTitle='Remove from favorites'] Remove button tooltip/label.
   * @returns {HTMLElement} The generated row element.
   */
  _sourceRow(entry, {
    icon = null,
    iconUrl = null,
    activate,
    remove = null,
    removeTitle = 'Remove from favorites'
  }) {
    const row = document.createElement('div');
    row.className = 'h-explorer-source-row';

    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'h-explorer-source-select';
    select.title = entry.title || '';
    const marker = iconUrl ? document.createElement('img') : document.createElement('span');
    if (iconUrl) {
      marker.className = 'h-explorer-record-type-icon';
      marker.src = iconUrl;
      marker.alt = '';
      marker.width = 18;
      marker.height = 18;
      marker.addEventListener('error', () => { marker.hidden = true; }, { once: true });
    } else {
      marker.className = icon || 'fa-solid fa-star';
      marker.setAttribute('aria-hidden', 'true');
    }
    const title = document.createElement('span');
    title.className = 'h-explorer-source-title';
    title.textContent = entry.title || entry.key;
    if (icon !== false) select.append(marker);
    select.append(title);
    select.addEventListener('click', () => void activate());
    row.append(select);

    if (remove) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'heurist-icon-button h-explorer-source-remove';
      button.title = $HR(removeTitle);
      button.setAttribute('aria-label', button.title);
      button.innerHTML = '<span class="fa-solid fa-xmark" aria-hidden="true"></span>';
      button.addEventListener('click', remove);
      row.append(button);
    }
    return row;
  }

  /**
   * Build a pinned panel's chrome (header with help/unpin/close actions, body) around its content.
   *
   * @private
   * @param {object} options Panel definition; see {@link ExplorerControlPanel#pinPanel}.
   * @returns {HTMLElement} The generated pinned panel element.
   */
  _createPinnedPanel({ id, title, content, onHelp }) {
    const panel = document.createElement('section');
    panel.className = 'h-explorer-pinned-tool';
    panel.dataset.pinnedTool = id;

    const header = document.createElement('div');
    header.className = 'h-toolbar h-explorer-pinned-tool-header';
    const heading = document.createElement('strong');
    heading.className = 'h-i18n';
    heading.textContent = title;
    const actions = document.createElement('div');
    actions.className = 'h-explorer-tool-panel-actions';

    if (typeof onHelp === 'function') {
      const help = document.createElement('button');
      help.type = 'button';
      help.className = 'heurist-icon-button';
      help.title = $HR('Help');
      help.setAttribute('aria-label', help.title);
      help.innerHTML = '<span class="fa-solid fa-circle-question" aria-hidden="true"></span>';
      help.addEventListener('click', onHelp);
      actions.append(help);
    }

    const unpin = document.createElement('button');
    unpin.type = 'button';
    unpin.className = 'heurist-icon-button';
    unpin.title = $HR('Unpin');
    unpin.setAttribute('aria-label', unpin.title);
    unpin.innerHTML = '<span class="fa-solid fa-thumbtack-slash" aria-hidden="true"></span>';
    unpin.addEventListener('click', () => this.unpinPanel(id));

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'heurist-icon-button';
    close.title = $HR('Close');
    close.setAttribute('aria-label', close.title);
    close.innerHTML = '<span class="fa-solid fa-xmark" aria-hidden="true"></span>';
    close.addEventListener('click', () => this.hidePinnedPanel(id));

    const body = document.createElement('div');
    body.className = 'h-explorer-pinned-tool-body';
    body.append(content);
    actions.append(unpin, close);
    header.append(heading, actions);
    panel.append(header, body);
    return panel;
  }

  /**
   * Build a list section heading.
   *
   * @private
   * @param {string} value Heading text.
   * @returns {HTMLElement}
   */
  _sectionTitle(value) {
    const title = document.createElement('h3');
    title.className = 'h-explorer-source-section-title h-i18n';
    title.textContent = value;
    return title;
  }

  /**
   * Build an "empty list" placeholder message.
   *
   * @private
   * @param {string} value Message text.
   * @returns {HTMLElement}
   */
  _emptyMessage(value) {
    const message = document.createElement('p');
    message.className = 'h-explorer-panel-empty h-i18n';
    message.textContent = value;
    return message;
  }

  /**
   * Show the shared flyout with new content, title, and header actions.
   *
   * @private
   * @param {string} title Flyout title.
   * @param {Node} content Flyout body content.
   * @param {Element|null} [anchor] Element to align the flyout to.
   * @param {object} [options] Flyout presentation options.
   * @param {string|null} [options.headerVariant] `'filter'` applies the filter-specific header style.
   * @param {Function|null} [options.onHelp] Shows and wires the header's help action when provided.
   * @param {Function|null} [options.onPin] Shows and wires the header's pin action when provided.
   * @param {boolean} [options.fullHeight=false] Apply the tall flyout variant.
   * @returns {void}
   */
  _showToolPanel(title, content, anchor = null, {
    headerVariant = null,
    onHelp = null,
    onPin = null,
    fullHeight = false,
    headerActions = []
  } = {}) {
    this.flyoutTitle.textContent = title;
    setHeaderIcon(this.flyoutIcon, this._listIcon(this.activeTool));
    this.flyoutExtra.replaceChildren(...headerActions);
    this.flyoutBody.replaceChildren(content);
    this.flyoutHeader.classList.toggle('h-filter-header', headerVariant === 'filter');
    this.flyout.classList.toggle('h-explorer-filter-panel', headerVariant === 'filter');
    this.flyout.classList.toggle('h-explorer-tool-panel-tall', fullHeight);
    this._helpHandler = typeof onHelp === 'function' ? onHelp : null;
    this.flyoutHelp.hidden = !this._helpHandler;
    this._pinHandler = typeof onPin === 'function' ? onPin : null;
    this.flyoutPin.hidden = !this._pinHandler;
    this.flyout.hidden = false;
    this.flyout.classList.add('open');
    this._alignFlyout(anchor);
    applyI18n(this.flyout);
    this.flyoutBody.querySelector('input, button, select, textarea')?.focus();
  }

  /**
   * Position the flyout's top edge level with its anchor, clamped within the parent.
   *
   * @private
   * @param {Element|null} anchor Element to align to.
   * @returns {void}
   */
  _alignFlyout(anchor) {
    if (!this.flyout || !this.parent || !(anchor instanceof Element)) {
      this.flyout.style.top = '0px';
      return;
    }

    const parentRect = this.parent.getBoundingClientRect();
    // "In panes" toolbar: the buttons are in the West pane; open below the clicked one
    if (this._toolbarPosition === 'panes') {
      const rect = anchor.getBoundingClientRect();
      const below = Math.max(0, Math.round(rect.bottom - parentRect.top));
      const maximumLeft = Math.max(0, parentRect.width - this.flyout.offsetWidth);
      this.flyout.style.top = `${below}px`;
      this.flyout.style.left = `${Math.round(Math.max(0, Math.min(rect.left - parentRect.left, maximumLeft)))}px`;
      this.flyout.style.setProperty('--h-tool-panel-top', `${below}px`);
      return;
    }
    this.flyout.style.removeProperty('left');
    // horizontal toolbar: open below it (its height grows when the buttons wrap)
    if (this._toolbarPosition === 'horizontal' && this.leftRail?.element) {
      const below = Math.max(0, Math.round(this.leftRail.element.getBoundingClientRect().bottom - parentRect.top));
      this.flyout.style.top = `${below}px`;
      this.flyout.style.setProperty('--h-tool-panel-top', `${below}px`);
      return;
    }
    this.flyout.style.removeProperty('--h-tool-panel-top');

    const anchorRect = anchor.getBoundingClientRect();
    const requestedTop = anchorRect.top - parentRect.top;
    const maximumTop = Math.max(0, parentRect.height - this.flyout.offsetHeight);
    const top = Math.max(0, Math.min(requestedTop, maximumTop));

    this.flyout.style.top = `${Math.round(top)}px`;
  }

  /**
   * Close the flyout when it's already showing the given tool, acting as a toggle-off.
   *
   * @private
   * @param {string} id Tool id to check against the currently active tool.
   * @returns {boolean} True when the flyout was open for `id` and has now been closed.
   */
  _toggleIfActive(id) {
    if (this.activeTool !== id || this.flyout?.hidden) {
      return false;
    }

    this.closeToolPanel();
    return true;
  }

  /**
   * Record the active tool id and reflect it on the left rail's button states.
   *
   * @private
   * @param {string|null} id Tool id, or `null` to clear.
   * @returns {void}
   */
  _setActiveTool(id) {
    const previous = this.activeTool;
    this.activeTool = id;
    // only the popup's button changes; Search and a docked list keep their state
    if (previous && previous !== id) this.leftRail?.setActive(previous, false);

    if (id) {
      this.leftRail?.setActive(id, true);
    }
    this.syncAuthoringButtons();
  }

  /**
   * Reflect each presentation type's current visibility onto the right rail's toggle buttons.
   *
   * @private
   * @returns {void}
   */
  _syncPresentationButtons() {
    if (!this.rightRail || !this.application.layout) {
      return;
    }

    for (const type of MODULE_TYPES) {
      this.rightRail.setActive(
        type,
        this.application.layout.isPresentationVisible(type)
      );
    }
  }

  /**
   * Close the flyout on a pointerdown outside it, the rails, and any open top-layer dialog.
   *
   * @private
   * @param {PointerEvent} event Originating document pointerdown event.
   * @returns {void}
   */
  _handleOutsidePointer(event) {
    if (!this.flyout || this.flyout.hidden) {
      return;
    }

    // A modal dialog (HFilterBuilder, HMsg, …) renders in the top layer as a
    // child of <body>, so it is not contained by the flyout. Clicks inside it
    // - or on its backdrop - must not tear down the search flyout underneath.
    if (event.target instanceof Element && event.target.closest('dialog[open]')) {
      return;
    }

    if (
      this.flyout.contains(event.target)
      || this.leftRail?.element?.contains(event.target)
      || this.rightRail?.element?.contains(event.target)
    ) {
      return;
    }

    this.closeToolPanel();
  }
}

/**
 * Filters every user has at the top of the Saved Filters list, above its search
 * (Artem, 2026-10-14); not records: they run their query as a plain query.
 */
const BUILTIN_FILTERS = [
  { id: 'builtin:recent', title: 'Recent', query: 'sortby:-m after:"1 week ago"' },
  { id: 'builtin:all-by-date', title: 'All by date', query: 'sortby:-m' }
];

/** HFilter options of the search and the kind filter; the panel keeps them in `view` (`text`, `kinds`). */
function searchView(view) {
  return {
    kindFilter: true,
    searchText: view.text,
    onSearch: (text) => { view.text = text; },
    kinds: view.kinds,
    onKinds: (kinds) => { view.kinds = kinds; }
  };
}

/**
 * Lists that can be docked in the West pane (Explorer configuration), by left-rail
 * button id: title and content builder (called with the control panel as `this`).
 */
const DOCKED_LISTS = {
  'saved-filters': { title: 'Saved Filters', build() { return this._buildSavedFiltersPanel(); } },
  'record-types': { title: 'Record Types', build() { return this._buildRecordTypesPanel(); } },
  'query-sources': {
    title: 'Query Sources',
    heading() { return this._sourcesTitle('query-sources'); },
    build() { return this._buildQuerySourcesPanel(); },
    actions() { return this._sourcesHeaderActions('query-sources'); }
  },
  favorites: { title: 'Favorites', build() { return this._buildFavoritesPanel(); } },
  history: { title: 'History', build() { return this._buildHistoryPanel(); } },
  workspace: {
    title: 'Workspace',
    heading() { return this._sourcesTitle('workspace'); },
    build() { return this._buildWorkspacePanel(); },
    actions() { return this._sourcesHeaderActions('workspace'); }
  }
};

/** The two lists of the Query Sources panel: the chosen workspace; "Selected" or the list of workspaces (the Workspace button; plan 21b). */
const SOURCES_LISTS = Object.freeze(['query-sources', 'workspace']);

/** @returns {string} Icon classes of a button of the left toolbar. */
function toolIcon(id) {
  return leftButtons().find((button) => button.id === id)?.icon || '';
}

/** The icon element before the title of a panel. */
function headerIcon(icon) {
  const element = document.createElement('span');
  element.setAttribute('aria-hidden', 'true');
  setHeaderIcon(element, icon);
  return element;
}

/** Change it; without an icon it is hidden. */
function setHeaderIcon(element, icon) {
  element.className = `h-explorer-panel-icon ${icon}`;
  element.hidden = !icon;
}

/** Build the left rail's button definitions. */
function leftButtons() {
  return [
    // Search (the Query Source editor) is separated from the lists that feed it (2026-10-03)
    { id: 'search', icon: 'fa-solid fa-magnifying-glass', title: 'Search', hint: 'Query builder and source editor', group: 'author' },
    { id: 'saved-filters', icon: 'fa-solid fa-filter', title: 'Filters', hint: 'Browse and apply saved filters', group: 'find' },
    { id: 'record-types', icon: 'fa-solid fa-shapes', title: 'Entities', hint: 'Search by record type', group: 'find' },
    { id: 'query-sources', icon: 'fa-solid fa-filter', title: 'Sources', hint: 'Saved data sources (filter and presentation settings)', group: 'find' },
    { id: 'favorites', icon: 'fa-solid fa-star', title: 'Favorites', hint: 'Starred filters, record types and sources', group: 'activity' },
    { id: 'history', icon: 'fa-solid fa-clock-rotate-left', title: 'History', hint: 'Recently viewed data sources', group: 'activity' },
    { id: 'workspace', icon: 'fa-regular fa-object-group', title: 'Workspace', hint: 'List of workspaces: your sets of Query Sources', group: 'activity' },
    { id: 'subsets', icon: 'fa-solid fa-arrows-left-right-to-line', title: 'Subsets', hint: 'Restrict further searches to a subset of records', group: 'subsets' },
    // the Test edit form (plan 14a) moved to the Options menu (2026-10-25)
    { id: 'add-record', icon: 'fa-solid fa-circle-plus', title: 'Add record', hint: 'Add a new record', group: 'edit' }
    // Manage Filters / Manage Sources remain hidden until their workflows
    // replace the legacy management widgets.
  ];
}

/** Build the right rail's button definitions (also the module icons/titles of the pane tabs ("In panes" toolbar)). */
export function rightButtons() {
  return [
    { id: 'data', icon: 'fa-solid fa-table', title: 'Result', hint: 'List, cards or tabular presentation of records', group: 'presentations', toggle: true },
    { id: 'map', icon: 'fa-solid fa-map-location-dot', title: 'Map', hint: 'Map view of records', group: 'presentations', toggle: true },
    { id: 'graph', icon: 'fa-solid fa-hexagon-nodes', title: 'Graph', hint: 'Network graph of linked records', group: 'presentations', toggle: true },
    { id: 'timeline', icon: 'fa-regular fa-clock', title: 'Timeline', hint: 'Timeline view of dated records', group: 'presentations', toggle: true },
    { id: 'recordview', icon: 'fa-regular fa-address-card', title: 'Record', hint: 'Detailed information for the selected record', group: 'presentations', toggle: true },
    { id: 'report', icon: 'fa-regular fa-file', title: 'Report', hint: 'Custom reports editor', group: 'tools', toggle: true },
    { id: 'crosstabs', icon: 'fa-solid fa-chart-column', title: 'Crosstabs', hint: 'Cross-tabulation and chart analysis', group: 'tools', toggle: true },
    { id: 'actions', icon: 'fa-solid fa-bolt', title: 'Actions', hint: 'Dashboard of actions for the current filtered result or selection', group: 'tools', toggle: true },
    { id: 'export', icon: 'fa-solid fa-file-export', title: 'Export', hint: 'Export records in various formats', group: 'tools', toggle: true },
    { id: 'storymap', icon: 'fa-solid fa-route', title: 'Story map', hint: 'The story of the selected record: its elements as cards and their places on the map', group: 'tools', toggle: true },
    { id: 'help', icon: 'fa-solid fa-circle-question', title: 'Help', hint: 'Explorer help and user guide', group: 'settings' },
    { id: 'options', icon: 'fa-solid fa-gear', title: 'Options', hint: 'Configuration, tools and help', group: 'settings' }
  ];
}

// moved to shared (used by the reports manager too); re-exported for existing imports
export { ownerSections };
