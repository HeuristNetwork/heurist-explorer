/**
 * @file cmsEdit.js
 * @brief Editable document of a v4 website record for the CMS designer (plan 27c §7).
 *
 * A website record holds three HTML parts (header 2-929, home content 2-4, footer 2-940); a
 * page holds one (2-4). All parts of a record share one configuration (2-1187: instances and
 * styles) and one set of translations (2-1202: language => {node id: html}). The designer
 * edits the parts of one record through this model; every operation keeps the
 * configuration and the translations in step (no orphan instances, node styles or
 * translations).
 *
 * HTML is read by a small parser for the well-formed HTML the server stores (HTMLPurifier
 * output); it needs no DOM, so the tests run in node. The inner HTML of text blocks
 * (`data-h-text`) and instance hosts (`data-h-instance`) is kept as it is. Elements with
 * `data-h-node` are the nodes of the structure tree; only the part root and controls
 * (`data-h-control`) take children. The caption of a group (its first child, a heading or
 * `summary` text block: the label of a tab or accordion panel) is not a node of the tree:
 * it is edited through its group (caption / setCaption). A media element (`figure` with `data-h-media`, §33) is a
 * text block whose HTML is made by the designer (cmsMedia.js); its settings are in the configuration `media`.
 *
 *   const doc = new CmsRecordDocument({ parts: { content: html }, config: json, translations });
 *   const id = doc.insertElement('content', 'columns2', { id: null, position: 'inside' });
 *   doc.move(id, { id: other, position: 'before' });
 *   const { parts, configuration, translations } = doc.serialize();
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

import { checkCmsDocument, CMS_CONFIG_VERSION, CMS_NAME, CMS_SCHEMA, cmsInstanceDataSource, parseCmsConfig } from './cmsDocument.js';
import { CMS_MEDIA_DEFAULTS } from './cmsMedia.js';
import { CMS_COLLAPSE, CMS_LAYERS, CMS_OVERLAYS, CMS_POPUP_OPEN, cmsAnchorsOf, cmsOverlayAnchor, isCmsPopup } from './cmsLayers.js';
import { ITEM_COLORS } from './cmsMenu.js';
import { addBlogFeed, addPageName, buildTemplatePage, CMS_TEAM_TEMPLATE, CMS_TEMPLATE_PAGES, oneColumn } from './cmsPageTemplates.js';
import { normalizeCmsFilterValues } from './cmsSavedFilter.js';

/** HTML parts of a record: field key => role. */
export const CMS_PARTS = Object.freeze(['header', 'content', 'footer']);

/** Controls that take children (plan 27c §5.1). */
export const CMS_CONTROLS = Object.freeze(['group', 'tabs', 'accordion']);

/**
 * Styles of tabs (plan 27k §3, `data-h-item-style`; StoredText allows the same): `tabs` (the default, no attribute) and
 * the item styles of the menus.
 */
export const CMS_TAB_STYLES = Object.freeze(['tabs', 'links', 'underline', 'pills', 'buttons', 'outline']);

/**
 * The look of tabs from stored settings (tabs of Record cards, plan 27n1 §2d): `vertical` or `horizontal`, a style of
 * CMS_TAB_STYLES (else `tabs`).
 *
 * @param {{orientation?: string, style?: string}|null} [look]
 * @returns {{orientation: 'horizontal'|'vertical', style: string}}
 */
export function cmsTabsLook(look = null) {
  return { orientation: look?.orientation === 'vertical' ? 'vertical' : 'horizontal',
    style: CMS_TAB_STYLES.includes(look?.style) ? look.style : 'tabs' };
}

/**
 * Reveal on scroll of an element (plan 27k §6, `data-h-reveal`; StoredText allows the same). Plan 27n §8: slide down,
 * left, right (side slide), zoom. Initially hidden is an option of its own (`data-h-hidden`, review §18.2b).
 */
export const CMS_REVEALS = Object.freeze(['fade', 'up', 'down', 'left', 'right', 'zoom']);

/** Elements the designer can add (§5.2). */
export const CMS_ELEMENTS = Object.freeze(['text', 'media', 'group', 'columns2', 'columns3', 'tabs', 'accordion', 'explorer',
  'data', 'map', 'timeline', 'graph', 'recordview', 'menu', 'report', 'cards', 'gallery', 'headerSet', 'field', 'language',
  'actionmenu', 'social', 'badges', 'siteFooter', 'email', 'breadcrumbs', 'filter', 'storymap', 'crosstabs', 'mapPanels']);

/**
 * Fields of the website record in the header default set (plan 27f §13): logo, title, subtitle (concept codes of
 * DT_FILE_RESOURCE, DT_NAME, DT_ALTERNATE_NAME). The banner (DT_CMS_BANNER 99-951) is the background of the header.
 */
export const CMS_HEADER_FIELDS = Object.freeze({ logo: '2-38', title: '2-1', subtitle: '3-1009' });

/** Blocks of the footer composer (plan 27f §3.2), in their order in the footer. */
export const CMS_FOOTER_BLOCKS = Object.freeze(['badges', 'links', 'social', 'copyright', 'heurist', 'host']);

/** Title of the powered by Heurist link (WebsiteStarter::POWERED_TITLE, as in the legacy websites). */
const POWERED_TITLE = 'This website is generated by Heurist, an academic knowledge management system developed under the '
  + 'direction of Dr Ian Johnson, chief programmer Artem Osmakov';

/**
 * The powered by Heurist line of a footer (review 2026-11-10; WebsiteStarter::poweredBy): a link with the Heurist logo
 * of the website bundle.
 *
 * @param {string} baseUrl Heurist base URL (ends with "/").
 * @returns {string} HTML of a text element.
 */
export function cmsPoweredBy(baseUrl) {
  return `<p><a class="h-site-powered" href="https://heuristnetwork.org" target="_blank" rel="noopener" title="${escapeAttr(POWERED_TITLE)}">`
    + `powered by <img src="${escapeAttr(`${baseUrl || ''}hclient/bundles/heurist-website/assets/branding/h6logo32.png`)}" alt="" height="16"> Heurist</a></p>`;
}

/**
 * The hosted at line of a footer (review 2026-11-10; WebsiteStarter::hostedAt): the logo of the host organisation, a
 * link to it when the installation has its URL.
 *
 * @param {{logo: string, url?: ?string}} host HostInfo of the server (`host` of the website summary).
 * @returns {string} HTML of a text element.
 */
export function cmsHostedAt(host) {
  const inner = `<span>hosted at: </span><img src="${escapeAttr(host.logo)}" alt="Host organisation" height="35">`;
  return `<p>${host.url ? `<a class="h-site-hosted" href="${escapeAttr(host.url)}" target="_blank" rel="noopener">${inner}</a>`
    : `<span class="h-site-hosted">${inner}</span>`}</p>`;
}

/** Starting content of a new page (plan 27c §15 #4): blank (one text, §19), text and column combinations, templates. */
export const CMS_PAGE_PRESETS = Object.freeze(['blank', 'text', 'columns2', 'columns3', 'textColumns2', 'textColumns3']);

/**
 * The own styles of the header default set (review 2026-11-14), by element; the same in WebsiteStarter::HEADER_STYLES
 * (PHP). One row on normal screens; on medium screens the menu below the logo, title and language switch; no subtitle
 * on narrow screens; on small screens the logo, the menu button and the language switch, no title.
 */
export const CMS_HEADER_SET_STYLES = Object.freeze({
  set: { display: 'flex', 'flex-wrap': 'wrap', 'align-items': 'center', gap: '0.5rem 1.5rem', padding: '0.75rem 0',
    narrow: { gap: '0.5rem 1rem' } },
  logo: { flex: '0 0 auto', 'line-height': '0' },
  brand: { display: 'flex', 'flex-direction': 'column', gap: '2px', flex: '0 1 auto', 'min-width': '0',
    medium: { flex: '1 1 auto' }, small: { display: 'none' } },
  title: { margin: '0', 'font-family': 'var(--h-site-heading-font)', 'font-size': '2em', 'line-height': '1.2',
    color: 'var(--h-site-heading-color)', medium: { 'font-size': '1.6em' }, narrow: { 'font-size': '1.2em' }, small: { display: 'none' } },
  subtitle: { margin: '0', color: 'var(--h-color-text-muted)', narrow: { display: 'none' } },
  menu: { 'min-height': '0', flex: '1 1 0', 'min-width': '0', medium: { order: '1', flex: '1 1 100%' },
    // small screens: the free space between the logo and the language switch, collapsed when it does not fit, the button
    // on the right (HMenu is-narrow, 2026-11-15)
    small: { order: '1', flex: '1 1 0', 'text-align': 'right' } },
  language: { 'min-height': '0', flex: '0 0 auto', small: { order: '2' } }
});

/** The Smarty report of the template Team (plan 27e): a file name, record ids differ per database (cmsPageTemplates.js). */
export { CMS_TEAM_TEMPLATE };

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW_TAGS = new Set(['script', 'style', 'textarea']);
const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const MODULES = ['explorer', 'data', 'map', 'timeline', 'graph', 'recordview'];

/**
 * Parse an HTML fragment into a tree: `{type: 'element', tag, attrs: [[name, value]], children, raw?}` and
 * `{type: 'text', text}` (text, comments). Text blocks, hosts and script/style keep their inner HTML in `raw`.
 *
 * @param {string} html
 * @returns {{type: 'root', children: Array<object>}}
 */
export function parseCmsHtml(html) {
  const root = { type: 'root', children: [] };
  const source = String(html ?? '');
  const stack = [root];
  const pattern = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
  let last = 0;
  let match;
  const top = () => stack[stack.length - 1];
  const addText = (text) => { if (text) top().children.push({ type: 'text', text }); };
  while ((match = pattern.exec(source))) {
    addText(source.slice(last, match.index));
    last = pattern.lastIndex;
    if (match[0].startsWith('<!--')) {
      addText(match[0]);
    } else if (match[1]) {
      const tag = match[1].toLowerCase();
      const index = stack.findLastIndex((node) => node.tag === tag);
      if (index > 0) stack.length = index; // closes it and anything left open inside
    } else {
      const tag = match[2].toLowerCase();
      const element = { type: 'element', tag, attrs: parseAttributes(match[3] || ''), children: [] };
      top().children.push(element);
      if (VOID.has(tag) || match[4] === '/') continue;
      if (RAW_TAGS.has(tag) || hasAttr(element, 'data-h-text') || hasAttr(element, 'data-h-instance')) {
        const end = closingIndex(source, tag, last);
        element.raw = source.slice(last, end.start);
        last = end.end;
        pattern.lastIndex = last;
        continue;
      }
      stack.push(element);
    }
  }
  addText(source.slice(last));
  return root;
}

/**
 * HTML of a tree (or of one element).
 *
 * @param {object} node Root, element or text.
 * @returns {string}
 */
export function serializeCmsHtml(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text;
  if (node.type === 'root') return node.children.map(serializeCmsHtml).join('');
  const attrs = node.attrs.map(([name, value]) => ` ${name}="${escapeAttr(value)}"`).join('');
  if (VOID.has(node.tag)) return `<${node.tag}${attrs}>`;
  const inner = node.raw !== undefined ? node.raw : node.children.map(serializeCmsHtml).join('');
  return `<${node.tag}${attrs}>${inner}</${node.tag}>`;
}

/** A new node or instance id that is not in `used`: prefix + 6 characters (as WebsiteStarter::id). */
export function newCmsId(prefix, used = new Set()) {
  for (;;) {
    let id = prefix;
    for (let index = 0; index < 6; index++) id += ID_ALPHABET[Math.floor(Math.random() * ID_ALPHABET.length)];
    if (!used.has(id)) return id;
  }
}

/** Editable website or page record: its HTML parts, configuration and translations. */
export class CmsRecordDocument {
  /**
   * @param {object} options
   * @param {Object<string, string>} options.parts HTML by part: `content`, and `header` / `footer` for a website.
   * @param {string|object} [options.config] Configuration (2-1187), JSON or object.
   * @param {Object<string, Object<string, string>>} [options.translations] Language => {node id: html}.
   */
  constructor({ parts = {}, config = '', translations = {} } = {}) {
    this.roots = {};
    for (const name of CMS_PARTS) {
      if (typeof parts[name] === 'string') this.roots[name] = parseCmsHtml(parts[name]);
    }
    const parsed = typeof config === 'string' ? parseCmsConfig(config) : { config: clone(config), issues: [] };
    this.config = parsed.config;
    this.config.instances = isMap(this.config.instances) ? this.config.instances : {};
    this.config.styles = isMap(this.config.styles) ? this.config.styles : {};
    this.config.media = isMap(this.config.media) ? this.config.media : {};
    this.configIssues = parsed.issues;
    this.translations = clone(isMap(translations) ? translations : {});
  }

  /** Part names of this record, in page order. */
  partNames() {
    return CMS_PARTS.filter((name) => this.roots[name]);
  }

  /**
   * A snapshot of the whole document (undo).
   *
   * @returns {string}
   */
  snapshot() {
    return JSON.stringify({ roots: this.roots, config: this.config, translations: this.translations });
  }

  /** Go back to a snapshot. */
  restore(snapshot) {
    const state = JSON.parse(snapshot);
    this.roots = state.roots;
    this.config = state.config;
    this.translations = state.translations;
  }

  /**
   * Values to save: HTML of the parts, the configuration JSON and the translations by language.
   *
   * @returns {{parts: Object<string, string>, configuration: string, translations: Object<string, object>}}
   */
  serialize() {
    const parts = {};
    for (const name of this.partNames()) parts[name] = serializeCmsHtml(this.roots[name]);
    const config = { ...this.config, schema: CMS_SCHEMA };
    for (const key of ['instances', 'styles']) if (isMap(config[key]) && !Object.keys(config[key]).length) config[key] = {};
    if (isMap(config.media) && !Object.keys(config.media).length) delete config.media;
    const translations = {};
    for (const [language, blocks] of Object.entries(this.translations)) {
      // a copy: the serialized state is the saved state of the designer, `setTranslation` changes the live blocks
      if (isMap(blocks) && Object.keys(blocks).length) translations[language] = { ...blocks };
    }
    return { parts, configuration: JSON.stringify(config), translations };
  }

  /**
   * HTML of a part, with the translations of a language put into the text blocks (preview).
   *
   * @param {string} part
   * @param {string|null} [language] Language of the translations; null = the original.
   */
  html(part, language = null) {
    const root = this.roots[part];
    if (!root) return '';
    const texts = language ? this.translations[language] || {} : null;
    if (!texts || !Object.keys(texts).length) return serializeCmsHtml(root);
    const copy = clone(root);
    walk(copy, (node) => {
      const id = attr(node, 'data-h-node');
      if (hasAttr(node, 'data-h-text') && id && typeof texts[id] === 'string') node.raw = texts[id];
    });
    return serializeCmsHtml(copy);
  }

  /**
   * The structure tree of a part: nodes with their kind, label and children.
   *
   * @param {string} part
   * @returns {Array<{id: string, kind: string, tag: string, label: string, control: string|null, instance: string|null,
   *          media: string|null, type: string|null, preset: string|null, configured: boolean, caption: string|null,
   *          children: Array}>}
   *          caption: node id of the caption of a group (not an item itself).
   */
  tree(part) {
    const root = this.roots[part];
    return root ? this._items(root) : [];
  }

  _items(container) {
    const items = [];
    const caption = captionOf(container);
    for (const child of container.children) {
      if (child.type !== 'element' || child === caption) continue;
      const id = attr(child, 'data-h-node');
      if (!id) {
        items.push(...this._items(child)); // a wrapper without an id: its nodes go up
        continue;
      }
      const instanceId = attr(child, 'data-h-instance');
      const instance = instanceId ? this.config.instances[instanceId] : null;
      items.push({
        id,
        kind: kindOf(child),
        tag: child.tag,
        label: labelOf(child, instance),
        control: attr(child, 'data-h-control'),
        // the name of the element (plan 27n §9)
        name: attr(child, 'data-h-name') || '',
        instance: instanceId,
        media: attr(child, 'data-h-media'),
        field: attr(child, 'data-h-field'),
        // a field reference without text in the snapshot (the server writes the value): the designer shows the field name
        fieldOnly: Boolean(attr(child, 'data-h-field')) && hasAttr(child, 'data-h-text') && !plain(child.raw || ''),
        type: instance?.type || null,
        // an action menu with the social media preset (its name in the tree, review 27n §21.4)
        social: instance?.settings?.preset === 'social',
        preset: attr(child, 'data-h-style'),
        configured: instanceId ? isConfigured(instance) : !hasAttr(child, 'data-h-media') || Boolean(this.media(id)?.settings.file),
        caption: attr(captionOf(child), 'data-h-node'),
        // multilevel layout (plan 27o): a stage, an overlay kind
        layers: CMS_LAYERS.includes(attr(child, 'data-h-layers')) ? attr(child, 'data-h-layers') : '',
        overlay: CMS_OVERLAYS.includes(attr(child, 'data-h-overlay')) ? attr(child, 'data-h-overlay') : '',
        children: child.raw === undefined ? this._items(child) : []
      });
    }
    return items;
  }

  /**
   * An element by node id: the element, its parent and part.
   *
   * @returns {{node: object, parent: object, part: string}|null}
   */
  find(id) {
    for (const part of this.partNames()) {
      const found = findNode(this.roots[part], id);
      if (found) return { ...found, part };
    }
    return null;
  }

  /** Whether an element (node id; null = the part root) takes children. */
  isContainer(id) {
    if (id == null) return true;
    const node = this.find(id)?.node;
    return Boolean(node) && node.raw === undefined && CMS_CONTROLS.includes(attr(node, 'data-h-control'));
  }

  /**
   * Whether a node may be put at a place: inside a container (last child), or before / after a node. Never into
   * itself or one of its descendants.
   *
   * @param {string} id Node to move.
   * @param {{id: string|null, position: 'inside'|'before'|'after', part?: string}} target
   */
  canDrop(id, target) {
    const moving = this.find(id);
    if (!moving) return false;
    if (target.id === id) return false;
    if (target.id != null && findNode(moving.node, target.id)) return false;
    if (target.position === 'inside') return this.isContainer(target.id);
    return target.id != null && Boolean(this.find(target.id));
  }

  /**
   * Add an element (§5.2) at a place: inside the target container (last child), before or after the target node.
   *
   * @param {string} part Part of the place when the target is the root.
   * @param {string} element One of CMS_ELEMENTS.
   * @param {{id: string|null, position: 'inside'|'before'|'after'}} target
   * @param {object} [options] `blocks` of the footer composer (siteFooter), `year` of its copyright.
   * @returns {string} Node id of the new element.
   */
  insertElement(part, element, target = { id: null, position: 'inside' }, options = {}) {
    const node = this._create(element, options);
    this._place(part, node, target);
    // Map with panels (plan 27o): the caption of its panel (a section labelled by it)
    if (element === 'mapPanels') {
      const panel = node.children.find((child) => child.type === 'element' && attr(child, 'data-h-overlay') === 'panel');
      if (panel) this.setCaption(attr(panel, 'data-h-node'), 'Panel');
    }
    return attr(node, 'data-h-node');
  }

  /**
   * Move a node.
   *
   * @param {string} id
   * @param {{id: string|null, position: 'inside'|'before'|'after', part?: string}} target
   * @returns {boolean} False when the place is not allowed.
   */
  move(id, target) {
    if (!this.canDrop(id, target)) return false;
    const moving = this.find(id);
    removeChild(moving.parent, moving.node);
    this._place(target.part || moving.part, moving.node, target);
    if (hasAttr(moving.node, 'data-h-control')) this._removeEmpty(moving.parent);
    return true;
  }

  /**
   * Remove a node with its descendants, their node styles, translations and instances. A group, tabs or
   * accordion left without elements (its caption only) when a group is removed or moved out of it goes too.
   *
   * @returns {boolean}
   */
  remove(id) {
    const found = this.find(id);
    if (!found) return false;
    removeChild(found.parent, found.node);
    this._forget(found.node);
    if (hasAttr(found.node, 'data-h-control')) this._removeEmpty(found.parent);
    return true;
  }

  /**
   * Add a panel (a group with a caption and a text) at the end of tabs or an accordion.
   *
   * @param {string} id Tabs or accordion.
   * @returns {string|null} Node id of the new panel.
   */
  addPanel(id) {
    const node = this.find(id)?.node;
    const control = node ? attr(node, 'data-h-control') : null;
    if (control !== 'tabs' && control !== 'accordion') return null;
    const panel = this._panel(control, node.children.filter((child) => child.type === 'element').length + 1, this._usedIds());
    node.children.push(panel);
    return attr(panel, 'data-h-node');
  }

  /**
   * Caption of a group: node id, plain text and translations (language => plain text), or null.
   *
   * @param {string} id Group.
   * @returns {{id: string, text: string, translations: Object<string, string>}|null}
   */
  caption(id) {
    const node = captionOf(this.find(id)?.node);
    if (!node) return null;
    const captionId = attr(node, 'data-h-node');
    const translations = {};
    for (const [language, blocks] of Object.entries(this.translations)) {
      if (typeof blocks?.[captionId] === 'string') translations[language] = plain(blocks[captionId]);
    }
    return { id: captionId, text: plain(node.raw || ''), translations };
  }

  /**
   * The panels of tabs or an accordion (groups; their captions are the labels), in their order.
   *
   * @param {string} id Tabs or accordion.
   * @returns {string[]} Node ids; empty for another node.
   */
  panels(id) {
    const node = this.find(id)?.node;
    if (!node || !['tabs', 'accordion'].includes(attr(node, 'data-h-control'))) return [];
    return node.children.filter((child) => child.type === 'element' && attr(child, 'data-h-control') === 'group')
      .map((child) => attr(child, 'data-h-node')).filter(Boolean);
  }

  /**
   * The tabs or accordion of a panel.
   *
   * @param {string} id Panel.
   * @returns {string|null} Node id, or null when the node is not a panel.
   */
  panelControl(id) {
    const found = this.find(id);
    return found && ['tabs', 'accordion'].includes(attr(found.parent, 'data-h-control')) ? attr(found.parent, 'data-h-node') : null;
  }

  /** Whether a node is a panel of tabs or an accordion (its caption is the panel label). */
  isPanel(id) {
    const found = this.find(id);
    return Boolean(found) && ['tabs', 'accordion'].includes(attr(found.parent, 'data-h-control'));
  }

  /**
   * Set the caption of a group (plain text) and its translations. A new caption is an `h3` (`summary` in
   * `details`); an empty text removes it, but not on a panel of tabs or an accordion (it is the panel label).
   * A group with a caption is a `section` labelled by its caption (`aria-labelledby`), without one a `div`
   * (§20; panels keep their tags).
   *
   * @param {string} id Group.
   * @param {string} text
   * @param {Object<string, string>} [translations] Language => plain text (empty = no translation).
   * @returns {boolean} False when nothing was set.
   */
  setCaption(id, text, translations = {}) {
    const found = this.find(id);
    if (!found || attr(found.node, 'data-h-control') !== 'group' || found.node.raw !== undefined) return false;
    const panel = this.isPanel(id);
    let caption = captionOf(found.node);
    const value = String(text ?? '').trim();
    if (!value) {
      if (!caption || panel) return false;
      removeChild(found.node, caption);
      this._forget(caption);
      if (found.node.tag === 'section') found.node.tag = 'div';
      removeAttr(found.node, 'aria-labelledby');
      return true;
    }
    if (!caption) {
      const tag = found.node.tag === 'details' ? 'summary' : 'h3';
      caption = element$(tag, [['data-h-node', newCmsId('n', this._usedIds())], ['data-h-text', '']], '');
      found.node.children.unshift(caption);
    }
    if (!panel && found.node.tag === 'div') found.node.tag = 'section';
    if (!panel) labelSection(found.node);
    caption.raw = escapeText(value);
    const captionId = attr(caption, 'data-h-node');
    for (const [language, translation] of Object.entries(translations || {})) {
      const translated = String(translation ?? '').trim();
      this.setTranslation(language, captionId, translated ? escapeText(translated) : '');
    }
    return true;
  }

  /**
   * The group of a caption (a click on a caption in the preview selects its group).
   *
   * @param {string} id Node id.
   * @returns {string|null} Node id of the group, or null when the node is not a caption.
   */
  captionGroup(id) {
    const found = this.find(id);
    if (!found?.parent || captionOf(found.parent) !== found.node) return null;
    return attr(found.parent, 'data-h-node');
  }

  /** Forget the node styles, translations and instances of a removed node and its descendants. */
  _forget(node) {
    const { nodes, instances, media } = idsIn(node);
    for (const nodeId of nodes) {
      if (isMap(this.config.styles.nodes)) delete this.config.styles.nodes[nodeId];
      for (const blocks of Object.values(this.translations)) if (isMap(blocks)) delete blocks[nodeId];
    }
    const hosts = this._instanceHosts();
    for (const instanceId of instances) if (!hosts.has(instanceId)) delete this.config.instances[instanceId];
    const elements = this._mediaElements();
    for (const mediaId of media) if (!elements.has(mediaId)) delete this.config.media[mediaId];
  }

  /** Remove a control that has no elements left but its caption (then its parent the same way). */
  _removeEmpty(container) {
    const id = container?.type === 'element' ? attr(container, 'data-h-node') : null;
    if (!id || !hasAttr(container, 'data-h-control')) return;
    const caption = captionOf(container);
    if (container.children.some((child) => child.type === 'element' && child !== caption)) return;
    this.remove(id);
  }

  /**
   * Copy a node (§5.3). *structure*: containers and text blocks with styles and presets, texts empty;
   * *all*: with texts and translations. Instances become new instances of the same type with default settings.
   *
   * @param {string} id
   * @param {'structure'|'all'} [mode]
   * @returns {object|null} Clipboard value, or null (an instance alone can not be copied).
   */
  copy(id, mode = 'all') {
    const found = this.find(id);
    if (!found || hasAttr(found.node, 'data-h-instance')) return null;
    const node = clone(found.node);
    const styles = {};
    const translations = {};
    const instances = {};
    const media = {};
    walk(node, (element) => {
      const nodeId = attr(element, 'data-h-node');
      if (nodeId && isMap(this.config.styles.nodes?.[nodeId])) styles[nodeId] = clone(this.config.styles.nodes[nodeId]);
      // a media element is copied with its file and settings (static content), also in structure mode
      const mediaId = attr(element, 'data-h-media');
      if (mediaId && isMap(this.config.media[mediaId])) media[mediaId] = clone(this.config.media[mediaId]);
      if (hasAttr(element, 'data-h-text')) {
        if (mode === 'structure' && !mediaId) {
          element.raw = placeholderText(element);
        } else if (nodeId) {
          for (const [language, blocks] of Object.entries(this.translations)) {
            if (typeof blocks?.[nodeId] === 'string') (translations[language] ||= {})[nodeId] = blocks[nodeId];
          }
        }
      }
      const instanceId = attr(element, 'data-h-instance');
      if (instanceId) {
        const instance = this.config.instances[instanceId];
        instances[instanceId] = { kind: instance?.kind || 'module', type: instance?.type || 'data' };
      }
    });
    return { format: 'heurist-cms-clip', mode, sourceId: id, html: serializeCmsHtml(node), styles, translations, instances, media };
  }

  /**
   * Paste a clipboard value with new ids. Not into the copied node itself or one of its descendants.
   *
   * @param {object} clip Value of copy().
   * @param {string} part Part of the place when the target is the root.
   * @param {{id: string|null, position: 'inside'|'before'|'after'}} target The copied element or a place inside it means:
   *        after the copied element, as its sibling.
   * @returns {string|null} Node id of the pasted element, or null when the place is not allowed.
   */
  paste(clip, part, target) {
    if (clip?.format !== 'heurist-cms-clip') return null;
    const source = clip.sourceId ? this.find(clip.sourceId) : null;
    if (source && target.id != null && findNode(source.node, target.id)) target = { id: clip.sourceId, position: 'after' };
    if (target.position === 'inside' ? !this.isContainer(target.id) : !this.find(target.id)) return null;
    const node = parseCmsHtml(clip.html).children.find((child) => child.type === 'element');
    if (!node) return null;
    const used = this._usedIds();
    walk(node, (element) => {
      const oldId = attr(element, 'data-h-node');
      if (oldId) {
        const nodeId = newCmsId('n', used);
        used.add(nodeId);
        setAttr(element, 'data-h-node', nodeId);
        if (isMap(clip.styles?.[oldId])) this._nodeStyles()[nodeId] = clone(clip.styles[oldId]);
        for (const [language, blocks] of Object.entries(clip.translations || {})) {
          if (typeof blocks?.[oldId] === 'string') (this.translations[language] ||= {})[nodeId] = blocks[oldId];
        }
      }
      const oldInstance = attr(element, 'data-h-instance');
      if (oldInstance) {
        const instanceId = newCmsId('i', used);
        used.add(instanceId);
        setAttr(element, 'data-h-instance', instanceId);
        element.raw = '';
        const { kind, type } = clip.instances?.[oldInstance] || { kind: 'module', type: 'data' };
        this.config.instances[instanceId] = defaultInstance(kind, type);
      }
      const oldMedia = attr(element, 'data-h-media');
      if (oldMedia) {
        const mediaId = newCmsId('m', used);
        used.add(mediaId);
        setAttr(element, 'data-h-media', mediaId);
        this.config.media[mediaId] = clone(isMap(clip.media?.[oldMedia]) ? clip.media[oldMedia] : CMS_MEDIA_DEFAULTS);
      }
    });
    // the label of a pasted section follows the new id of its caption
    walk(node, (element) => { if (hasAttr(element, 'aria-labelledby')) labelSection(element); });
    this._place(part, node, target);
    return attr(node, 'data-h-node');
  }

  /** Inner HTML of a text block. */
  text(id) {
    const node = this.find(id)?.node;
    return node && hasAttr(node, 'data-h-text') ? node.raw || '' : '';
  }

  /**
   * A media element (§33): its media id, settings (configuration `media`), HTML and translations (language => HTML).
   *
   * @param {string} id Node id.
   * @returns {{mediaId: string, settings: object, html: string, translations: Object<string, string>}|null}
   */
  media(id) {
    const node = this.find(id)?.node;
    const mediaId = node ? attr(node, 'data-h-media') : null;
    if (!mediaId) return null;
    const translations = {};
    for (const [language, blocks] of Object.entries(this.translations)) {
      if (typeof blocks?.[id] === 'string') translations[language] = blocks[id];
    }
    return { mediaId, settings: { ...CMS_MEDIA_DEFAULTS, ...(this.config.media[mediaId] || {}) }, html: node.raw || '', translations };
  }

  /**
   * Set a media element: its settings, the HTML made from them and the HTML of each language of the website.
   *
   * @param {string} id Node id.
   * @param {{settings: object, html: string, translations?: Object<string, string>, view?: {type: string, url: string}|null}} value
   *        `view`: what the action Player / Viewer opens (cmsMediaView), the same for all languages. Languages left out lose
   *        their translation.
   * @returns {boolean}
   */
  setMedia(id, { settings, html, translations = {}, view = null }) {
    const node = this.find(id)?.node;
    const mediaId = node ? attr(node, 'data-h-media') : null;
    if (!mediaId) return false;
    this.config.media[mediaId] = { ...CMS_MEDIA_DEFAULTS, ...settings };
    node.raw = String(html ?? '');
    if (view) {
      setAttr(node, 'data-h-view', view.type);
      setAttr(node, 'data-h-full', view.url);
    } else {
      removeAttr(node, 'data-h-view');
      removeAttr(node, 'data-h-full');
    }
    // the media and its caption centred or right in the element (2026-11-14); left: no attribute
    if (['center', 'right'].includes(settings?.align)) setAttr(node, 'data-h-align', settings.align);
    else removeAttr(node, 'data-h-align');
    for (const language of Object.keys(this.translations)) if (!Object.hasOwn(translations, language)) this.setTranslation(language, id, '');
    for (const [language, text] of Object.entries(translations)) this.setTranslation(language, id, String(text ?? ''));
    return true;
  }

  /**
   * The field of a text block (plan 27e).
   *
   * @param {string} id Node id.
   * @returns {string|null} `data-h-field`.
   */
  field(id) {
    const node = this.find(id)?.node;
    return node ? attr(node, 'data-h-field') : null;
  }

  /**
   * Set or remove the field of a text block. The value comes from the record: the translations of the block are removed.
   *
   * @param {string} id Node id.
   * @param {string|null} reference `207439.2-1`, `website.2-1`; null: typed text again.
   * @param {string} [html] The last resolved value (snapshot).
   * @returns {boolean}
   */
  setField(id, reference, html = '') {
    const node = this.find(id)?.node;
    if (!node || !hasAttr(node, 'data-h-text') || hasAttr(node, 'data-h-media')) return false;
    node.attrs = node.attrs.filter(([name]) => name !== 'data-h-field' && (reference || name !== 'data-h-link'));
    if (reference) {
      node.attrs.push(['data-h-field', reference]);
      node.raw = String(html ?? '');
      for (const language of Object.keys(this.translations)) this.setTranslation(language, id, '');
    }
    return true;
  }

  /**
   * The action of a Record field element (plan 27g §6).
   *
   * @param {string} id Node id.
   * @returns {string|null} `data-h-link`: `url`, `page:<id>` (a record page) or `goto:<id>` (Go to a page, 2026-11-14;
   *          `goto:home` the home page: the logo of the header set, written before the website has an id).
   */
  fieldLink(id) {
    const node = this.find(id)?.node;
    return node ? attr(node, 'data-h-link') : null;
  }

  /**
   * The values of a Saved filter link of a Record field element (`data-h-link-values`, plan 27j), or null.
   *
   * @param {string} id Node id.
   * @returns {object|null}
   */
  fieldLinkValues(id) {
    const node = this.find(id)?.node;
    const text = node ? attr(node, 'data-h-link-values') : null;
    if (!text) return null;
    try {
      const values = JSON.parse(text);
      return values && typeof values === 'object' && !Array.isArray(values) ? values : null;
    } catch {
      return null;
    }
  }

  /**
   * Set or remove the action of a Record field element.
   *
   * @param {string} id Node id.
   * @param {string|null} link `url`, `page:<id>`, `goto:<id>|goto:home`, `filter:<page>:<source>` (Saved filter, plan 27j;
   *        `filter:<page>:f<saved filter>`, plan 27l §7.2);
   *        null or '': none.
   * @param {object|null} [values] The values of a Saved filter (`data-h-link-values`, within CMS_FILTER_LIMITS).
   * @returns {boolean}
   */
  setFieldLink(id, link, values = null) {
    const node = this.find(id)?.node;
    if (!node || !hasAttr(node, 'data-h-field')) return false;
    if (link && /^(url|page:\d+|goto:(\d+|home)|filter:\d+:f?\d+)$/.test(link)) setAttr(node, 'data-h-link', link);
    else removeAttr(node, 'data-h-link');
    const filterValues = link && link.startsWith('filter:') ? normalizeCmsFilterValues(values).values : {};
    if (Object.keys(filterValues).length) setAttr(node, 'data-h-link-values', JSON.stringify(filterValues));
    else removeAttr(node, 'data-h-link-values');
    return true;
  }

  /** Set the inner HTML of a text block. */
  setText(id, html) {
    const node = this.find(id)?.node;
    if (!node || !hasAttr(node, 'data-h-text')) return false;
    node.raw = String(html ?? '');
    return true;
  }

  /** Translation of a text block, or ''. */
  translation(language, id) {
    return String(this.translations[language]?.[id] ?? '');
  }

  /** Set (or remove with an empty value) the translation of a text block. */
  setTranslation(language, id, html) {
    const text = String(html ?? '');
    if (!text.trim()) {
      if (this.translations[language]) delete this.translations[language][id];
      return;
    }
    (this.translations[language] ||= {})[id] = text;
  }

  /**
   * The group an element is in (not tabs or accordions): its node id and preset (`data-h-style`).
   *
   * @param {string} id
   * @returns {{id: string, preset: string|null}|null}
   */
  parentGroup(id) {
    const parent = this.find(id)?.parent;
    if (!parent || parent.type !== 'element' || attr(parent, 'data-h-control') !== 'group' || !hasAttr(parent, 'data-h-node')) return null;
    return { id: attr(parent, 'data-h-node'), preset: attr(parent, 'data-h-style') || null };
  }

  /** Own style of a node (a copy), or {}. */
  nodeStyle(id) {
    return clone(this.config.styles.nodes?.[id] || {});
  }

  /** Set the own style of a node; an empty style removes it. */
  setNodeStyle(id, style) {
    if (isMap(style) && Object.keys(style).length) {
      this._nodeStyles()[id] = clone(style);
    } else if (isMap(this.config.styles.nodes)) {
      delete this.config.styles.nodes[id];
    }
  }

  /** Own style of the page (`styles.page`, plan 27i §9: the page is the root group; a copy), or {}. */
  pageStyle() {
    return clone(isMap(this.config.styles.page) ? this.config.styles.page : {});
  }

  /** Set the own style of the page; an empty style removes it. */
  setPageStyle(style) {
    if (isMap(style) && Object.keys(style).length) this.config.styles.page = clone(style); else delete this.config.styles.page;
  }

  /**
   * Own style of the header or footer (`styles.header` / `styles.footer` of the website record, review 2026-11-16: the
   * root of the part as the page is the root of the content; a copy), or {}.
   *
   * @param {'header'|'footer'} part
   * @returns {object}
   */
  partStyle(part) {
    return clone(['header', 'footer'].includes(part) && isMap(this.config.styles[part]) ? this.config.styles[part] : {});
  }

  /**
   * Set the own style of the header or footer; an empty style removes it.
   *
   * @param {'header'|'footer'} part
   * @param {object} style
   */
  setPartStyle(part, style) {
    if (!['header', 'footer'].includes(part)) return;
    if (isMap(style) && Object.keys(style).length) this.config.styles[part] = clone(style); else delete this.config.styles[part];
  }

  /** The background video of a group (`data-h-bg-video`, the key of a registered file, plan 27i §9 D), or ''. */
  backgroundVideo(id) {
    return attr(this.find(id)?.node, 'data-h-bg-video') || '';
  }

  /** Set the background video of a group; '' removes it. The site runtime adds the video element. */
  setBackgroundVideo(id, key) {
    const node = this.find(id)?.node;
    if (!node || attr(node, 'data-h-control') !== 'group') return false;
    const value = String(key ?? '').trim();
    if (value && !/^[A-Za-z0-9]+$/.test(value)) return false;
    if (value) setAttr(node, 'data-h-bg-video', value); else removeAttr(node, 'data-h-bg-video');
    return true;
  }

  /**
   * Orientation, style and colours of tabs (plan 27k §3, 27n §7): `data-h-orientation` (`vertical`, else horizontal),
   * `data-h-item-style` (an item style of the menus, else `tabs`) and `data-h-colors` (ITEM_COLORS, else '').
   *
   * @param {string} id Tabs.
   * @returns {{orientation: string, style: string, colors: string}|null} Null when the node is not tabs.
   */
  tabsLook(id) {
    const node = this.find(id)?.node;
    if (!node || attr(node, 'data-h-control') !== 'tabs') return null;
    const style = attr(node, 'data-h-item-style');
    const colors = attr(node, 'data-h-colors');
    return { orientation: attr(node, 'data-h-orientation') === 'vertical' ? 'vertical' : 'horizontal',
      style: CMS_TAB_STYLES.includes(style) ? style : 'tabs', colors: ITEM_COLORS.includes(colors) ? colors : '' };
  }

  /**
   * Set the orientation and style of tabs; the defaults (horizontal, tabs) remove the attributes.
   *
   * @param {string} id Tabs.
   * @param {{orientation?: string, style?: string, colors?: string}} look
   * @returns {boolean} Whether something changed.
   */
  setTabsLook(id, { orientation = 'horizontal', style = 'tabs', colors = '' } = {}) {
    const node = this.find(id)?.node;
    if (!node || attr(node, 'data-h-control') !== 'tabs') return false;
    const before = JSON.stringify(this.tabsLook(id));
    if (orientation === 'vertical') setAttr(node, 'data-h-orientation', 'vertical'); else removeAttr(node, 'data-h-orientation');
    if (style !== 'tabs' && CMS_TAB_STYLES.includes(style)) setAttr(node, 'data-h-item-style', style); else removeAttr(node, 'data-h-item-style');
    if (ITEM_COLORS.includes(colors)) setAttr(node, 'data-h-colors', colors); else removeAttr(node, 'data-h-colors');
    return JSON.stringify(this.tabsLook(id)) !== before;
  }

  /**
   * Options of an accordion (plan 27k §6): `multiple` several sections open at a time (`data-h-multiple`; default one),
   * `firstOpen` the first section open at start (`data-h-first-open`).
   *
   * @param {string} id Accordion.
   * @returns {{multiple: boolean, firstOpen: boolean}|null} Null when the node is not an accordion.
   */
  accordionLook(id) {
    const node = this.find(id)?.node;
    if (!node || attr(node, 'data-h-control') !== 'accordion') return null;
    return { multiple: attr(node, 'data-h-multiple') === 'true', firstOpen: attr(node, 'data-h-first-open') === 'true' };
  }

  /**
   * Set the options of an accordion; false removes the attribute.
   *
   * @param {string} id Accordion.
   * @param {{multiple?: boolean, firstOpen?: boolean}} look
   * @returns {boolean} Whether something changed.
   */
  setAccordionLook(id, { multiple = false, firstOpen = false } = {}) {
    const node = this.find(id)?.node;
    if (!node || attr(node, 'data-h-control') !== 'accordion') return false;
    const before = JSON.stringify(this.accordionLook(id));
    if (multiple) setAttr(node, 'data-h-multiple', 'true'); else removeAttr(node, 'data-h-multiple');
    if (firstOpen) setAttr(node, 'data-h-first-open', 'true'); else removeAttr(node, 'data-h-first-open');
    return JSON.stringify(this.accordionLook(id)) !== before;
  }

  /** Name of a node (plan 27n §9, `data-h-name`), '' without. */
  name(id) {
    return attr(this.find(id)?.node, 'data-h-name') || '';
  }

  /**
   * Set the name of a node; '' removes it. A name that does not fit CMS_NAME is refused (the designer checks that it is
   * unique on the page, also against the header and footer of the website).
   *
   * @param {string} id
   * @param {string} name
   * @returns {boolean} Whether something changed.
   */
  setName(id, name) {
    const node = this.find(id)?.node;
    const value = String(name ?? '').trim();
    if (!node || (value && !CMS_NAME.test(value))) return false;
    const before = this.name(id);
    if (value) setAttr(node, 'data-h-name', value); else removeAttr(node, 'data-h-name');
    return this.name(id) !== before;
  }

  /**
   * The named elements of this record (plan 27n §9): targets of the Show / hide action, unique names.
   *
   * @returns {Array<{id: string, name: string, part: string, type: string, popup: boolean}>} In document order.
   */
  names() {
    const result = [];
    const walk = (items, part) => {
      for (const item of items) {
        // popup: a popup of a multilevel layout (plan 27o), listed first by the Show / hide action
        if (item.name) result.push({ id: item.id, name: item.name, part, type: typeNameOf(item), popup: isCmsPopup(item.overlay) });
        walk(item.children, part);
      }
    };
    for (const part of this.partNames()) walk(this.tree(part), part);
    return result;
  }

  /** Whether a node is initially hidden (plan 27n §8, `data-h-hidden`): shown by a Show / hide action. */
  hidden(id) {
    return attr(this.find(id)?.node, 'data-h-hidden') === 'true';
  }

  /**
   * Initially hidden on or off.
   *
   * @param {string} id
   * @param {boolean} hidden
   * @returns {boolean} Whether something changed.
   */
  setHidden(id, hidden) {
    const node = this.find(id)?.node;
    if (!node) return false;
    const before = this.hidden(id);
    if (hidden) setAttr(node, 'data-h-hidden', 'true'); else removeAttr(node, 'data-h-hidden');
    return this.hidden(id) !== before;
  }

  /** Reveal on scroll of a node (plan 27k §6, `data-h-reveal`): one of CMS_REVEALS or ''. */
  reveal(id) {
    const value = attr(this.find(id)?.node, 'data-h-reveal');
    return CMS_REVEALS.includes(value) ? value : '';
  }

  /**
   * Set reveal on scroll of a node; '' (or an unknown value) removes it.
   *
   * @param {string} id
   * @param {string} value One of CMS_REVEALS or ''.
   * @returns {boolean} Whether something changed.
   */
  setReveal(id, value) {
    const node = this.find(id)?.node;
    if (!node) return false;
    const before = this.reveal(id);
    if (CMS_REVEALS.includes(value)) setAttr(node, 'data-h-reveal', value); else removeAttr(node, 'data-h-reveal');
    return this.reveal(id) !== before;
  }

  /** Whether a node is a group that can be a stage or an overlay (plan 27o): a group, not a panel of tabs / an accordion. */
  _layerGroup(id) {
    const found = this.find(id);
    if (!found || found.node.raw !== undefined || attr(found.node, 'data-h-control') !== 'group' || this.isPanel(id)) return null;
    return found;
  }

  /** The layout of a stage (plan 27o, `data-h-layers`): one of CMS_LAYERS, or '' (not a stage). */
  layers(id) {
    const value = attr(this._layerGroup(id)?.node, 'data-h-layers');
    return CMS_LAYERS.includes(value) ? value : '';
  }

  /**
   * Make a group a stage (`section` / `window`) or a normal group (''). A normal group again: its panels become normal
   * groups (a panel belongs to a stage); popups stay.
   *
   * @param {string} id
   * @param {string} value One of CMS_LAYERS or ''.
   * @returns {boolean} Whether something changed.
   */
  setLayers(id, value) {
    const found = this._layerGroup(id);
    if (!found) return false;
    const before = this.layers(id);
    if (CMS_LAYERS.includes(value)) {
      setAttr(found.node, 'data-h-layers', value);
    } else {
      removeAttr(found.node, 'data-h-layers');
      for (const child of found.node.children) {
        if (child.type === 'element' && attr(child, 'data-h-overlay') === 'panel') removeOverlay(child);
      }
    }
    return this.layers(id) !== before;
  }

  /** Whether a group is a direct child of a stage (it can be a panel, plan 27o). */
  inStage(id) {
    const found = this._layerGroup(id);
    return Boolean(found) && CMS_LAYERS.includes(attr(found.parent, 'data-h-layers'));
  }

  /**
   * The overlay settings of a group (plan 27o): kind ('' = not an overlay), anchor (the default of the kind when not
   * stored), collapse (panels: '' = can not collapse, `open`, `closed`), open (popups: '' = only by the button, `first`,
   * `always`).
   *
   * @param {string} id
   * @returns {{kind: string, anchor: string, collapse: string, open: string}}
   */
  overlay(id) {
    const node = this._layerGroup(id)?.node;
    const kind = CMS_OVERLAYS.includes(attr(node, 'data-h-overlay')) ? attr(node, 'data-h-overlay') : '';
    if (!kind) return { kind: '', anchor: '', collapse: '', open: '' };
    const collapse = attr(node, 'data-h-collapse');
    const open = attr(node, 'data-h-open');
    return { kind, anchor: cmsOverlayAnchor(kind, attr(node, 'data-h-anchor')),
      collapse: kind === 'panel' && CMS_COLLAPSE.includes(collapse) ? collapse : '',
      open: isCmsPopup(kind) && CMS_POPUP_OPEN.includes(open) ? open : '' };
  }

  /**
   * Set the overlay settings of a group (plan 27o). A panel only directly in a stage; the default anchor of a kind is not
   * stored; a popup is hidden at start by its kind (no `data-h-hidden`).
   *
   * @param {string} id
   * @param {{kind: string, anchor?: string, collapse?: string, open?: string}} settings Kind '' removes the overlay.
   * @returns {boolean} Whether something changed.
   */
  setOverlay(id, { kind = '', anchor = '', collapse = '', open = '' } = {}) {
    const found = this._layerGroup(id);
    if (!found) return false;
    const before = JSON.stringify(this.overlay(id));
    const hiddenBefore = this.hidden(id);
    if (!CMS_OVERLAYS.includes(kind) || (kind === 'panel' && !this.inStage(id))) {
      if (CMS_OVERLAYS.includes(kind)) return false;
      removeOverlay(found.node);
      return JSON.stringify(this.overlay(id)) !== before;
    }
    setAttr(found.node, 'data-h-overlay', kind);
    const value = cmsOverlayAnchor(kind, anchor);
    if (value === cmsAnchorsOf(kind)[0]) removeAttr(found.node, 'data-h-anchor'); else setAttr(found.node, 'data-h-anchor', value);
    if (kind === 'panel' && CMS_COLLAPSE.includes(collapse)) setAttr(found.node, 'data-h-collapse', collapse);
    else removeAttr(found.node, 'data-h-collapse');
    if (isCmsPopup(kind) && CMS_POPUP_OPEN.includes(open)) setAttr(found.node, 'data-h-open', open);
    else removeAttr(found.node, 'data-h-open');
    if (isCmsPopup(kind)) removeAttr(found.node, 'data-h-hidden');
    return JSON.stringify(this.overlay(id)) !== before || this.hidden(id) !== hiddenBefore;
  }

  /** Set the preset of a node (`data-h-style`); null removes it. */
  setPreset(id, name) {
    const node = this.find(id)?.node;
    if (!node) return false;
    if (name) setAttr(node, 'data-h-style', name); else removeAttr(node, 'data-h-style');
    return true;
  }

  /** The class attribute of a node (custom CSS classes of the user's own rules), or ''. */
  cssClass(id) {
    return attr(this.find(id)?.node, 'class') || '';
  }

  /** Set the class attribute of a node; an empty value removes it. */
  setCssClass(id, value) {
    const node = this.find(id)?.node;
    if (!node) return false;
    const text = String(value ?? '').trim().split(/\s+/).filter(Boolean).join(' ');
    if (text) setAttr(node, 'class', text); else removeAttr(node, 'class');
    return true;
  }

  /** Kind defaults (`styles.kinds`, a copy). */
  kinds() {
    return clone(this.config.styles.kinds || {});
  }

  /** Presets (`styles.presets`, a copy). */
  presets() {
    return clone(this.config.styles.presets || {});
  }

  /** Base settings (`styles.base`, a copy). */
  base() {
    return clone(this.config.styles.base || {});
  }

  /** Layout settings (`layout`, plan 27f: navigation mode, header / footer; a page: hide flags), a copy. */
  layout() {
    return clone(isMap(this.config.layout) ? this.config.layout : {});
  }

  /** Replace the layout settings; empty removes the key. */
  setLayout(layout) {
    if (isMap(layout) && Object.keys(layout).length) this.config.layout = clone(layout); else delete this.config.layout;
  }

  /** Replace kind defaults, presets and / or base settings (the Styles dialog). */
  setCommonStyles({ base, kinds, presets } = {}) {
    if (base !== undefined) this.config.styles.base = clone(base || {});
    if (kinds !== undefined) this.config.styles.kinds = clone(kinds || {});
    if (presets !== undefined) this.config.styles.presets = clone(presets || {});
  }

  /** Configuration of an instance (a copy), or null. */
  instance(instanceId) {
    const instance = this.config.instances[instanceId];
    return instance ? clone(instance) : null;
  }

  /**
   * Set the settings, state and page sync of an instance. `sync` (plan 27l §2.4): `all` (the default) is not stored.
   */
  setInstance(instanceId, { settings, state, records, selection, dataSource } = {}) {
    const instance = this.config.instances[instanceId];
    if (!instance) return false;
    if (settings !== undefined) instance.settings = clone(settings || {});
    if (state !== undefined) instance.state = state == null ? null : clone(state);
    // records and selection of a module (plan 27l §12): `records` null = the default (not written); `selection` true =
    // the default; they replace the `sync` of round 1
    if (records !== undefined) {
      // with the actions On selection of its `select:<id>` sources (plan 27l1 §3.6)
      if (records && Array.isArray(records.from)) {
        instance.records = { from: [...records.from] };
        const select = records.select && typeof records.select === 'object' ? records.select : null;
        if (select && Object.keys(select).length) instance.records.select = structuredClone(select);
      }
      else delete instance.records;
      delete instance.sync;
    }
    if (selection !== undefined) {
      if (selection === false) instance.selection = false;
      else delete instance.selection;
      delete instance.sync;
    }
    // its own records (plan 27l §11.3)
    if (dataSource !== undefined) {
      const value = cmsInstanceDataSource(dataSource, instance.type);
      if (value) instance.dataSource = clone(value);
      else delete instance.dataSource;
    }
    return true;
  }

  /**
   * Problems of the record (checkCmsDocument).
   *
   * @param {string} [baseUrl] Heurist base URL (background images).
   * @param {string[]} [otherInstances] Instances configured on the website (a page's header menu...).
   */
  check(baseUrl = '', otherInstances = []) {
    const parts = this.partNames().map((name) => serializeCmsHtml(this.roots[name]));
    return [...this.configIssues, ...checkCmsDocument(this.config, parts, this.translations, baseUrl, otherInstances)];
  }

  _create(element, options = {}) {
    const used = this._usedIds();
    const id = (prefix) => {
      const value = newCmsId(prefix, used);
      used.add(value);
      return value;
    };
    const text = () => element$('div', [['data-h-node', id('n')], ['data-h-text', '']], '<p>Text</p>');
    const group = (children = [], preset = null) => {
      const attrs = [['data-h-node', id('n')], ['data-h-control', 'group']];
      if (preset) attrs.push(['data-h-style', preset]);
      return element$('div', attrs, undefined, children);
    };
    // columns: an own style (a grid of equal columns, one column on narrow screens; plan 27c §31), so they do not
    // depend on the presets of the website; the texts need no style
    const columns = (count, preset) => {
      const node = group(Array.from({ length: count }, text), preset);
      this._nodeStyles()[attr(node, 'data-h-node')] = {
        display: 'grid', 'grid-template-columns': `repeat(${count}, minmax(0, 1fr))`, gap: '12px',
        narrow: { 'grid-template-columns': '1fr' }
      };
      return node;
    };
    switch (element) {
      case 'text': return text();
      // a text block with the value of a field of a record (plan 27e §22): `setField` gives its reference and snapshot
      case 'field': return element$('div', [['data-h-node', id('n')], ['data-h-text', ''], ['data-h-field', '']], '');
      case 'media': {
        // a figure (text block) whose HTML the designer makes from the file and the settings (§33)
        const mediaId = id('m');
        this.config.media[mediaId] = { ...CMS_MEDIA_DEFAULTS };
        return element$('figure', [['data-h-node', id('n')], ['data-h-media', mediaId], ['data-h-text', '']], '');
      }
      case 'group': return group();
      case 'mapPanels': {
        // a stage filling the window (plan 27o): a map as its base and one panel top right (its caption is set by
        // insertElement); the panel 20em wide
        const mapInstance = id('i');
        this.config.instances[mapInstance] = defaultInstance('module', 'map');
        const map = element$('div', [['data-h-node', id('n')], ['data-h-instance', mapInstance]], '');
        const panel = group([text()]);
        panel.attrs.push(['data-h-overlay', 'panel'], ['data-h-collapse', 'open']);
        this._nodeStyles()[attr(panel, 'data-h-node')] = { width: '20em' };
        const stage = group([map, panel]);
        stage.attrs.push(['data-h-layers', 'window']);
        return stage;
      }
      case 'columns2': return columns(2, 'columns2');
      case 'columns3': return columns(3, 'columns3');
      case 'tabs':
      case 'accordion':
        return element$('div', [['data-h-node', id('n')], ['data-h-control', element]], undefined, [1, 2].map((number) =>
          this._panel(element, number, used)));
      case 'report':
      case 'cards':
      case 'gallery':
      case 'email': {
        // widgets written by the server (plan 27e; the email form, plan 27h), without the min-height of the kind
        const instanceId = id('i');
        const nodeId = id('n');
        this.config.instances[instanceId] = defaultInstance('widget', element);
        this._nodeStyles()[nodeId] = { 'min-height': '0' };
        return element$('div', [['data-h-node', nodeId], ['data-h-instance', instanceId]], '');
      }
      case 'headerSet':
        return this._header(id, group);
      case 'siteFooter':
        return this._footer(options, id, group);
      case 'language':
      case 'actionmenu':
      case 'social':
      case 'badges': {
        // helper widgets (plan 27f): language switch, action menu (social media = its preset), badges; widget hosts
        // without the min-height of the instance kind
        const instanceId = id('i');
        const nodeId = id('n');
        const instance = defaultInstance('widget', element === 'social' ? 'actionmenu' : element);
        if (element === 'social') instance.settings = { preset: 'social', presentation: 'icons', items: [] };
        this.config.instances[instanceId] = instance;
        this._nodeStyles()[nodeId] = { 'min-height': '0' };
        return element$(element === 'language' ? 'div' : 'nav', [['data-h-node', nodeId], ['data-h-instance', instanceId]], '');
      }
      case 'filter': {
        // the Filter widget (plan 27l §3): the filters of the page; it runs them for the modules of the page
        const instanceId = id('i');
        const nodeId = id('n');
        this.config.instances[instanceId] = defaultInstance('widget', 'filter');
        this._nodeStyles()[nodeId] = { 'min-height': '0' };
        return element$('div', [['data-h-node', nodeId], ['data-h-instance', instanceId]], '');
      }
      case 'storymap': {
        // the story map (plan 27q1 §8): a stored Presentation set; a height of its own, the cards scroll inside
        const instanceId = id('i');
        const nodeId = id('n');
        this.config.instances[instanceId] = defaultInstance('widget', 'storymap');
        this._nodeStyles()[nodeId] = { height: '480px' };
        return element$('div', [['data-h-node', nodeId], ['data-h-instance', instanceId]], '');
      }
      case 'crosstabs': {
        // crosstabs (plan 27q2 §10): a stored Presentation set; the table and chart scroll inside its height
        const instanceId = id('i');
        const nodeId = id('n');
        this.config.instances[instanceId] = defaultInstance('widget', 'crosstabs');
        this._nodeStyles()[nodeId] = { height: '560px' };
        return element$('div', [['data-h-node', nodeId], ['data-h-instance', instanceId]], '');
      }
      case 'menu':
      case 'breadcrumbs': {
        // the website menu; breadcrumbs (plan 27k §6): a navigation written by the server too
        const instanceId = id('i');
        const nodeId = id('n');
        this.config.instances[instanceId] = defaultInstance('widget', element);
        // a new menu: Auto, vertical in a vertical header (review 27n §21; as the menu of the header set)
        if (element === 'menu') this.config.instances[instanceId].settings = { orientation: 'auto' };
        // a widget host: not the min-height of the instance kind (WebsiteStarter does the same)
        this._nodeStyles()[nodeId] = { 'min-height': '0' };
        return element$('nav', [['data-h-node', nodeId], ['data-h-instance', instanceId]], '');
      }
      default: {
        if (!MODULES.includes(element)) throw new Error(`Unknown element "${element}"`);
        const instanceId = id('i');
        this.config.instances[instanceId] = defaultInstance('module', element);
        return element$('div', [['data-h-node', id('n')], ['data-h-instance', instanceId]], '');
      }
    }
  }

  /**
   * The header default set (plan 27f §13): logo, title and subtitle of the website record, the main menu and the
   * language switch; the banner image of the website is the background of the header. Its look is in the own styles
   * of its elements (review 2026-11-14, CMS_HEADER_SET_STYLES): edited in the designer as any page. The classes stay
   * for the layout options (vertical header, collapsed) and the fallback CSS of older headers. The logo goes to the
   * home page (`goto:home`).
   */
  _header(id, group) {
    const styles = this._nodeStyles();
    const styled = (node, role, className) => {
      setAttr(node, 'class', className);
      const nodeId = attr(node, 'data-h-node');
      styles[nodeId] = { ...(styles[nodeId] || {}), ...clone(CMS_HEADER_SET_STYLES[role]) };
      return node;
    };
    const field = (code, role, className, html = '') => styled(element$('div', [['data-h-node', id('n')], ['data-h-text', ''],
      ['data-h-field', `website.${code}`]], html), role, className);
    const menu = this._create('menu');
    // vertical in a vertical header
    this.config.instances[attr(menu, 'data-h-instance')].settings = { orientation: 'auto' };
    const logo = field(CMS_HEADER_FIELDS.logo, 'logo', 'h-site-logo');
    setAttr(logo, 'data-h-link', 'goto:home');
    return styled(group([
      logo,
      styled(group([field(CMS_HEADER_FIELDS.title, 'title', 'h-site-title', 'Website title'),
        field(CMS_HEADER_FIELDS.subtitle, 'subtitle', 'h-site-subtitle')]), 'brand', 'h-site-brand'),
      styled(menu, 'menu', 'h-site-hset-menu'),
      styled(this._create('language'), 'language', 'h-site-hset-lang')
    ]), 'set', 'h-site-hset');
  }

  /**
   * The footer of the footer composer (plan 27f §3.2): the chosen blocks centred in three rows (review 2026-11-11):
   * partners and sponsors; links and follow us in two columns; copyright, powered by Heurist and hosted at in one grid
   * group (one column on narrow screens). Ordinary elements to change afterwards. Hosted at only when the installation
   * has a host organisation (`host`, HostInfo of the server).
   *
   * @param {{blocks?: string[], year?: number, baseUrl?: string, host?: {logo: string, url: ?string}|null}} options
   */
  _footer({ blocks = ['social', 'links', 'copyright', 'heurist', 'host'], year = new Date().getFullYear(), baseUrl = '', host = null } = {},
    id, group) {
    const style = (node, value) => {
      this._nodeStyles()[attr(node, 'data-h-node')] = value;
      return node;
    };
    const text = (html) => element$('div', [['data-h-node', id('n')], ['data-h-text', '']], html);
    const widget = (element, settings = null) => {
      const node = this._create(element);
      if (settings) Object.assign(this.config.instances[attr(node, 'data-h-instance')].settings, settings);
      return node;
    };
    // a block: a caption and its widget, centred
    const block = (children) => style(group(children), { display: 'flex', 'flex-direction': 'column', 'align-items': 'center', gap: '0.5rem' });
    const made = {
      badges: () => block([text('<p><strong>Partners and sponsors</strong></p>'), widget('badges')]),
      links: () => block([widget('actionmenu', { presentation: 'links' })]),
      social: () => block([text('<p><strong>Follow us</strong></p>'), widget('social')])
    };
    const credits = {
      copyright: () => text(`<p>© ${year} Website title</p>`),
      heurist: () => text(cmsPoweredBy(baseUrl)),
      host: () => (host?.logo ? text(cmsHostedAt(host)) : null)
    };
    const chosen = CMS_FOOTER_BLOCKS.filter((name) => blocks.includes(name));
    const columns = (count) => `repeat(${count}, minmax(0, 1fr))`;
    // rows (review 2026-11-11): partners and sponsors; links and follow us in two columns; the credits in a row
    const rows = [];
    if (chosen.includes('badges')) rows.push(made.badges());
    const middle = ['links', 'social'].filter((name) => chosen.includes(name)).map((name) => made[name]());
    if (middle.length > 1) {
      rows.push(style(group(middle), {
        display: 'grid', 'grid-template-columns': columns(middle.length), gap: '16px', 'align-items': 'start',
        narrow: { 'grid-template-columns': '1fr' }
      }));
    } else {
      rows.push(...middle);
    }
    const lines = chosen.filter((name) => credits[name]).map((name) => credits[name]()).filter(Boolean);
    if (lines.length) {
      rows.push(style(group(lines), {
        display: 'grid', 'grid-template-columns': columns(lines.length), gap: '12px', 'align-items': 'center',
        'text-align': 'center', narrow: { 'grid-template-columns': '1fr' }
      }));
    }
    return style(group(rows), { display: 'flex', 'flex-direction': 'column', gap: '16px', padding: '1rem', 'text-align': 'center' });
  }

  /** A panel of tabs (`section` with an `h3` caption) or of an accordion (`details` with `summary`), with a text. */
  _panel(control, number, used) {
    const id = () => {
      const value = newCmsId('n', used);
      used.add(value);
      return value;
    };
    const tabs = control === 'tabs';
    const caption = element$(tabs ? 'h3' : 'summary', [['data-h-node', id()], ['data-h-text', '']], `${tabs ? 'Tab' : 'Section'} ${number}`);
    const text = element$('div', [['data-h-node', id()], ['data-h-text', '']], '<p>Text</p>');
    return element$(tabs ? 'section' : 'details', [['data-h-node', id()], ['data-h-control', 'group']], undefined, [caption, text]);
  }

  _place(part, node, target) {
    let parent;
    let index;
    if (target.position === 'inside') {
      parent = target.id == null ? this.roots[part] : this.find(target.id)?.node;
      if (!parent) throw new Error(`No part or container for ${target.id ?? part}`);
      index = parent.children.length;
    } else {
      const found = this.find(target.id);
      if (!found) throw new Error(`No node ${target.id}`);
      parent = found.parent;
      index = parent.children.indexOf(found.node) + (target.position === 'after' ? 1 : 0);
    }
    parent.children.splice(index, 0, node);
  }

  _nodeStyles() {
    if (!isMap(this.config.styles.nodes)) this.config.styles.nodes = {};
    return this.config.styles.nodes;
  }

  _usedIds() {
    const used = new Set([...Object.keys(this.config.instances), ...Object.keys(this.config.media)]);
    for (const part of this.partNames()) {
      const { nodes, instances, media } = idsIn(this.roots[part]);
      for (const value of [...nodes, ...instances, ...media]) used.add(value);
    }
    return used;
  }

  _mediaElements() {
    const elements = new Set();
    for (const part of this.partNames()) for (const value of idsIn(this.roots[part]).media) elements.add(value);
    return elements;
  }

  _instanceHosts() {
    const hosts = new Set();
    for (const part of this.partNames()) for (const value of idsIn(this.roots[part]).instances) hosts.add(value);
    return hosts;
  }
}

/**
 * Content and configuration of a new page from a page preset (plan 27c §4).
 *
 * @param {string} preset One of CMS_PAGE_PRESETS, or `record`: a record page (plan 27g §6), an action menu with Back
 *        and one Record cards widget in mode `url` with `options.template`, no heading.
 * @param {string} title Page title (the first heading).
 * @param {object} [options] `template`: the Smarty report of a record page; `feed`: of a blog record page (plan 27i1),
 *        `{template, blogType, recordPage}` of the news feed beside the record (addBlogFeed); `layout`: the hide flags of the page
 *        (`hideHeader`, `hideFooter`); for the templates of CMS_TEMPLATE_PAGES
 *        (plan 27i §9) the options of buildTemplatePage (`values`, `site`, `mediaHtml`, `placeholderHtml`, `galleryHtml`,
 *        `assetUrl`, `language`).
 * @returns {{content: string, configuration: string, configure: string[]}} `configure`: nodes whose configuration
 *          opens after the page is added.
 */
export function cmsPageStarter(preset, title, { template = null, layout = null, ...templateOptions } = {}) {
  const doc = new CmsRecordDocument({ parts: { content: '' }, config: { schema: CMS_SCHEMA, instances: {}, styles: {} } });
  // the hide flags of the page (Add page form, plan 27i §9)
  if (layout && Object.keys(layout).length) doc.setLayout(layout);
  if (CMS_TEMPLATE_PAGES.includes(preset)) {
    const { configure } = buildTemplatePage(doc, preset, title, templateOptions);
    const { parts, configuration } = doc.serialize();
    return { content: parts.content, configuration, configure };
  }
  if (preset === 'record') {
    // a record page (plan 27g §6): an action menu with Back, then one Record cards widget showing the record of the
    // URL with a Smarty report, padding 20px (2026-11-12)
    const instanceOf = (node) => doc.find(node).node.attrs.find(([name]) => name === 'data-h-instance')[1];
    const items = [{ label: 'Back', icon: 'fa-solid fa-arrow-left', action: 'back' }];
    // a blog record page (plan 27i1, review 2 as Artem's page #210296): columns 1fr / 3fr; on the left a group of one
    // column with the news feed, on the right a group with the post and Back as a button below it
    const row = templateOptions.feed ? doc.insertElement('content', 'group') : null;
    if (row) {
      doc.setNodeStyle(row, { ...doc.nodeStyle(row), display: 'grid', gap: '24px', 'grid-template-columns': '1fr 3fr',
        'align-items': 'start', narrow: { 'grid-template-columns': '1fr' } });
      const left = doc.insertElement('content', 'group', { id: row, position: 'inside' });
      doc.setNodeStyle(left, { ...doc.nodeStyle(left), ...oneColumn('12px') });
      addBlogFeed(doc, left, templateOptions.feed);
    } else {
      const back = doc.insertElement('content', 'actionmenu');
      doc.setInstance(instanceOf(back), { settings: { presentation: 'links', items } });
    }
    const column = row ? doc.insertElement('content', 'group', { id: row, position: 'inside' }) : null;
    const cards = doc.insertElement('content', 'cards', column ? { id: column, position: 'inside' } : undefined);
    doc.setInstance(instanceOf(cards), { settings: { mode: 'url', query: null, template, presentation: 'list', action: 'none' } });
    doc.setNodeStyle(cards, { ...doc.nodeStyle(cards), padding: '20px' });
    if (column) {
      const back = doc.insertElement('content', 'actionmenu', { id: column, position: 'inside' });
      doc.setInstance(instanceOf(back), { settings: { presentation: 'row', style: 'buttons', items } });
    }
    const { parts, configuration } = doc.serialize();
    return { content: parts.content, configuration, configure: [] };
  }
  // the name of the page first (a Record field, review 27n §22), not a heading of the text
  addPageName(doc, title || 'Page');
  if (preset === 'blank') {
    // one text element (plan 27c §19)
    doc.setText(doc.insertElement('content', 'text'), '<p>Text</p>');
  } else if (preset === 'columns2' || preset === 'textColumns2') {
    if (preset === 'textColumns2') doc.insertElement('content', 'text');
    doc.insertElement('content', 'columns2');
  } else if (preset === 'columns3' || preset === 'textColumns3') {
    if (preset === 'textColumns3') doc.insertElement('content', 'text');
    doc.insertElement('content', 'columns3');
  } else {
    doc.insertElement('content', 'text');
  }
  const { parts, configuration } = doc.serialize();
  return { content: parts.content, configuration, configure: [] };
}

/** Kind of an element: control, text, instance or other. */
function kindOf(node) {
  if (hasAttr(node, 'data-h-instance')) return 'instance';
  if (hasAttr(node, 'data-h-media')) return 'media';
  if (hasAttr(node, 'data-h-text')) return 'text';
  if (hasAttr(node, 'data-h-control')) return 'control';
  return 'other';
}

/** The caption of a group: its first element when it is a heading or `summary` text block; else null. */
function captionOf(node) {
  if (!node || node.type !== 'element' || node.raw !== undefined || attr(node, 'data-h-control') !== 'group') return null;
  const first = node.children.find((child) => child.type === 'element');
  return first && hasAttr(first, 'data-h-text') && (HEADINGS.includes(first.tag) || first.tag === 'summary') ? first : null;
}

/** A `section` with a caption is labelled by it: `id` on the caption, `aria-labelledby` on the section (§20). */
function labelSection(node) {
  const caption = captionOf(node);
  if (!caption || node.tag !== 'section') {
    removeAttr(node, 'aria-labelledby');
    return;
  }
  const id = `h-${attr(caption, 'data-h-node')}`;
  setAttr(caption, 'id', id);
  setAttr(node, 'aria-labelledby', id);
}

/**
 * Names of the instance types in the tree and the lists of named elements (review 27n §21.3-4): the names of the Add
 * element list; `data` is Result as in Explorer, an action menu with the social preset is Social media.
 */
const INSTANCE_NAMES = Object.freeze({
  data: 'Result', map: 'Map', timeline: 'Timeline', graph: 'Graph', recordview: 'Record view', explorer: 'Explorer',
  crosstabs: 'Crosstabs', storymap: 'Story map', filter: 'Filter', menu: 'Menu', actionmenu: 'Action menu',
  social: 'Social media', language: 'Language switcher', breadcrumbs: 'Breadcrumbs', badges: 'Badges', email: 'Email form',
  cards: 'Record cards', gallery: 'Media gallery', report: 'Generated report'
});

/**
 * Type name of a tree item (plan 27n §9: `name · type` in the tree and the lists of named elements).
 *
 * @param {{type?: string|null, social?: boolean, media?: string|null, field?: string|null, control?: string|null,
 *        tag?: string}} item
 * @returns {string}
 */
export function typeNameOf(item) {
  if (item.type) {
    const type = item.type === 'actionmenu' && item.social ? 'social' : item.type;
    return INSTANCE_NAMES[type] || type;
  }
  if (item.media) return 'media';
  if (item.field) return 'field';
  if (item.control) return item.control;
  return item.tag === 'div' || /^(?:p|h[1-6])$/.test(item.tag || '') ? 'text' : (item.tag || 'element');
}

/** Short label of a tree item; a named element: `name · type` (plan 27n §9). */
function labelOf(node, instance) {
  const name = attr(node, 'data-h-name');
  if (name) {
    return `${name} · ${typeNameOf({ type: instance?.type, social: instance?.settings?.preset === 'social', media: attr(node, 'data-h-media'),
      field: attr(node, 'data-h-field'),
      control: attr(node, 'data-h-control'), tag: hasAttr(node, 'data-h-text') ? 'p' : node.tag })}`;
  }
  return plainLabelOf(node, instance);
}

/** Short label of a tree item without its name. */
function plainLabelOf(node, instance) {
  if (hasAttr(node, 'data-h-instance')) return instance?.type ? typeNameOf({ type: instance.type, social: instance.settings?.preset === 'social' }) : 'instance';
  if (hasAttr(node, 'data-h-media')) {
    // the caption, without the link to the viewer
    const text = plain(String(node.raw || '').replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' '));
    return text ? `media: ${text.length > 34 ? `${text.slice(0, 34)}…` : text}` : 'media';
  }
  if (hasAttr(node, 'data-h-text')) {
    const text = plain(node.raw || '');
    if (text) return text.length > 40 ? `${text.slice(0, 40)}…` : text;
    // no text: an image (a file field) or nothing; the reference tells the fields apart
    const image = /<img\b/i.test(node.raw || '');
    const field = attr(node, 'data-h-field');
    if (field) return `${image ? 'image' : 'empty'}: ${field}`;
    return image ? '(image)' : '(empty text)';
  }
  const control = attr(node, 'data-h-control');
  if (control) {
    const heading = node.children.find((child) => child.type === 'element' && (HEADINGS.includes(child.tag) || child.tag === 'summary'));
    const title = heading ? plain(heading.raw ?? serializeCmsHtml(heading)) : '';
    return title ? `${control}: ${title}` : control;
  }
  return node.tag;
}
// widgets that work with their defaults (empty settings): the menu, the language switch (Auto, review 2026-11-15), the
// breadcrumbs (mode path = {}, review 2026-11-16), the email form (a form on the page, review 27n §23.5)
const READY_WIDGETS = new Set(['menu', 'language', 'breadcrumbs', 'email']);

/** A configured instance: has settings (a pasted or new one has none), or a widget that works with its defaults. */
function isConfigured(instance) {
  if (!instance) return false;
  if (instance.kind === 'widget' && READY_WIDGETS.has(instance.type)) return true;
  return isMap(instance.settings) && Object.keys(instance.settings).length > 0;
}

function defaultInstance(kind, type) {
  return { kind, type, configVersion: CMS_CONFIG_VERSION, settings: {}, state: null };
}

/** Placeholder text of an emptied text block (copy structure): its heading stays a heading. */
function placeholderText(node) {
  if (HEADINGS.includes(node.tag) || node.tag === 'summary') return 'Title';
  return '<p>Text</p>';
}

function element$(tag, attrs, raw, children = []) {
  const node = { type: 'element', tag, attrs, children };
  if (raw !== undefined) node.raw = raw;
  return node;
}

function findNode(container, id) {
  for (const child of container.children || []) {
    if (child.type !== 'element') continue;
    if (attr(child, 'data-h-node') === id) return { node: child, parent: container };
    const found = child.raw === undefined ? findNode(child, id) : null;
    if (found) return found;
  }
  if (container.type === 'element' && attr(container, 'data-h-node') === id) return { node: container, parent: null };
  return null;
}

function removeChild(parent, node) {
  const index = parent.children.indexOf(node);
  if (index >= 0) parent.children.splice(index, 1);
}

function walk(node, visit) {
  if (node.type === 'element') visit(node);
  if (node.raw === undefined) for (const child of node.children || []) if (child.type === 'element') walk(child, visit);
}

function idsIn(node) {
  const nodes = [];
  const instances = [];
  const media = [];
  walk(node, (element) => {
    const id = attr(element, 'data-h-node');
    if (id) nodes.push(id);
    const instance = attr(element, 'data-h-instance');
    if (instance) instances.push(instance);
    const mediaId = attr(element, 'data-h-media');
    if (mediaId) media.push(mediaId);
  });
  return { nodes, instances, media };
}

function closingIndex(source, tag, from) {
  const pattern = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  pattern.lastIndex = from;
  let depth = 1;
  let match;
  while ((match = pattern.exec(source))) {
    if (match[1]) depth--; else if (!match[0].endsWith('/>')) depth++;
    if (depth === 0) return { start: match.index, end: pattern.lastIndex };
  }
  return { start: source.length, end: source.length };
}

function parseAttributes(source) {
  const attrs = [];
  for (const match of source.matchAll(/([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    attrs.push([match[1].toLowerCase(), decodeEntities(match[2] ?? match[3] ?? match[4] ?? '')]);
  }
  return attrs;
}

function attr(node, name) {
  const found = node?.attrs?.find(([key]) => key === name);
  return found ? found[1] : null;
}

function hasAttr(node, name) {
  return Boolean(node?.attrs?.some(([key]) => key === name));
}

function setAttr(node, name, value) {
  const found = node.attrs.find(([key]) => key === name);
  if (found) found[1] = String(value); else node.attrs.push([name, String(value)]);
}

function removeAttr(node, name) {
  node.attrs = node.attrs.filter(([key]) => key !== name);
}

/** Remove the overlay settings of a group (plan 27o). */
function removeOverlay(node) {
  for (const name of ['data-h-overlay', 'data-h-anchor', 'data-h-collapse', 'data-h-open']) removeAttr(node, name);
}

function decodeEntities(text) {
  return text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeText(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function plain(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function isMap(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
