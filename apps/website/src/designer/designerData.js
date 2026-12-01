/**
 * @file designerData.js
 * @brief Records of the CMS designer (plan 27c §8): a website or page record as an editable document, the
 *        PATCH body of the changed fields, translations of 2-1202, the menu tree and the preview URL.
 *
 * Fields (local ids from `GET /website/setup` codes): page content 2-4 (`content`), header 2-929, footer 2-940,
 * configuration 2-1187, translations 2-1202 (`xx:{json}` per language). A save sends only the fields that
 * changed, with the record's `rec_Modified` (plan 27c §8, 27d §4).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-website
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { CmsRecordDocument } from '#shared/site/cmsEdit.js';
import { upgradeFileUrls } from '#shared/data/fileUrls.js';

/** Part of a record => key of its field in the codes. */
export const PART_FIELDS = Object.freeze({ header: 'header', content: 'content', footer: 'footer' });

/**
 * The editable document of a record.
 *
 * Legacy file URLs (`?db=…&file=…`) of the parts, the configuration (styles, HTML of galleries and badges) and the
 * translations become the relative file endpoints (`./api/…`, plan 34): a part that is saved stores the new form.
 *
 * @param {object} record Record of `GET /{entity}/{id}` (details by field id).
 * @param {Object<string, number>} codes Local ids (WebsiteRepository::CONCEPTS names).
 * @param {{baseUrl?: string}} [options] Heurist base URL: absolute legacy URLs with it are upgraded too.
 * @returns {CmsRecordDocument}
 */
export function recordDocument(record, codes, { baseUrl = '' } = {}) {
  const details = record?.details || {};
  const website = Number(record?.rec_RecTypeID) === Number(codes.home);
  const upgrade = (value) => upgradeFileValues(value, baseUrl);
  const parts = { content: upgrade(firstValue(details[codes.content])) };
  if (website) {
    parts.header = upgrade(firstValue(details[codes.header]));
    parts.footer = upgrade(firstValue(details[codes.footer]));
  }
  // the configuration stays JSON text: the document checks it (parseCmsConfig)
  const config = firstValue(details[codes.configuration]);
  const parsed = typeof config === 'string' ? parseJsonObject(config) : null;
  return new CmsRecordDocument({
    parts,
    config: parsed ? JSON.stringify(upgrade(parsed)) : upgrade(config),
    translations: upgrade(parseTranslations(details[codes.translations]))
  });
}

/** Legacy file URLs in every string of a value (string, array, object) upgraded (plan 34). */
function upgradeFileValues(value, baseUrl) {
  if (typeof value === 'string') return upgradeFileUrls(value, { baseUrl });
  if (Array.isArray(value)) return value.map((item) => upgradeFileValues(item, baseUrl));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, upgradeFileValues(item, baseUrl)]));
  }
  return value;
}

/** An object of JSON text, or null (not JSON: the document reports it). */
function parseJsonObject(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Translations of 2-1202: one `xx:{json}` value per language (CmsValidator::translations).
 *
 * @param {Array<string|object>|string} values
 * @returns {Object<string, Object<string, string>>}
 */
export function parseTranslations(values) {
  const result = {};
  for (const raw of Array.isArray(values) ? values : [values]) {
    const value = raw && typeof raw === 'object' ? String(raw.value ?? '') : String(raw ?? '');
    const match = /^([A-Za-z]{2,3}):([\s\S]*)$/.exec(value);
    if (!match) continue;
    try {
      const blocks = JSON.parse(match[2]);
      if (blocks && typeof blocks === 'object' && !Array.isArray(blocks)) result[match[1].toLowerCase()] = blocks;
    } catch {
      // not ours: left out
    }
  }
  return result;
}

/** Values of 2-1202 for translations by language. */
export function translationValues(translations) {
  return Object.entries(translations || {}).map(([language, blocks]) => `${language}:${JSON.stringify(blocks)}`);
}

/**
 * Details of the fields that changed since the saved state (the PATCH body).
 *
 * @param {{parts: object, configuration: string, translations: object}} now Current `serialize()`.
 * @param {{parts: object, configuration: string, translations: object}} saved `serialize()` after load / save.
 * @param {Object<string, number>} codes
 * @returns {Object<string, Array<string>>} Field id => values; empty when nothing changed.
 */
export function changedDetails(now, saved, codes) {
  const details = {};
  for (const [part, key] of Object.entries(PART_FIELDS)) {
    if (now.parts[part] === undefined || now.parts[part] === saved.parts[part]) continue;
    details[codes[key]] = now.parts[part] ? [now.parts[part]] : [];
  }
  if (now.configuration !== saved.configuration) details[codes.configuration] = [now.configuration];
  if (JSON.stringify(now.translations) !== JSON.stringify(saved.translations)) {
    details[codes.translations] = translationValues(now.translations);
  }
  return details;
}

/**
 * Where a page sits in a menu tree.
 *
 * @param {Array<{id: number, children: Array}>} pages Menu tree (meta.website.pages).
 * @param {number} pageId
 * @returns {{parent: number, index: number, siblings: number[], page: object}|null} parent 0 = top menu.
 */
export function menuPlace(pages, pageId, parent = 0) {
  for (const [index, page] of (pages || []).entries()) {
    if (Number(page.id) === Number(pageId)) return { parent, index, siblings: pages.map((item) => Number(item.id)), page };
    const found = menuPlace(page.children, pageId, Number(page.id));
    if (found) return found;
  }
  return null;
}

/**
 * Pages of the Startup page selector (Navigation and layout, 2026-11-14): all menu pages depth first, sub pages indented;
 * not record pages (they need a record in the URL).
 *
 * @param {Array<{id: number, title: string, record?: boolean, children?: Array}>} pages Menu tree of the website.
 * @returns {Array<{id: number, title: string}>}
 */
export function startPageChoices(pages, depth = 0) {
  return (pages || []).flatMap((page) => [
    ...(page.record ? [] : [{ id: Number(page.id), title: `${'  '.repeat(depth)}${page.title || `#${page.id}`}` }]),
    ...startPageChoices(page.children, depth + 1)
  ]);
}

/** Ids of all sub pages (all levels) of a menu item. */
export function subPageIds(page) {
  return (page?.children || []).flatMap((child) => [Number(child.id), ...subPageIds(child)]);
}

/**
 * `assign` values of a page dropped on a tree item (website tree): parent and position in the parent's menu
 * without the page itself (the server removes it first).
 *
 * @param {Array<object>} pages Menu tree.
 * @param {number} pageId Dropped page.
 * @param {number} targetId Page it was dropped on; 0 = Home (the top menu).
 * @param {'before'|'inside'|'after'} position
 * @returns {{parent: number, index: number|null}|null} Null when not allowed (into itself or a sub page).
 */
export function dropPlace(pages, pageId, targetId, position) {
  const moving = menuPlace(pages, pageId);
  if (Number(targetId) === Number(pageId)) return null;
  if (moving && subPageIds(moving.page).includes(Number(targetId))) return null;
  if (position === 'inside' || !targetId) return { parent: Number(targetId) || 0, index: null };
  const target = menuPlace(pages, targetId);
  if (!target) return null;
  const siblings = target.siblings.filter((id) => id !== Number(pageId));
  const index = siblings.indexOf(Number(targetId)) + (position === 'after' ? 1 : 0);
  return { parent: target.parent, index };
}

/**
 * URL of the preview page: the design page of the server (plan 27c §6).
 *
 * @param {string} siteUrl URL of the website or standalone page (meta.website.url).
 * @param {number} pageId Page of the website (0 = home).
 * @param {string|null} language Preview language.
 * @param {{record?: number, search?: string}} [target] A link followed in the preview (plan 27n2): the record of a record
 *        page, the parameters of a Saved filter (`source=12&v.X1=a`).
 */
export function previewUrl(siteUrl, pageId = 0, language = null, { record = 0, search = '' } = {}) {
  const base = String(siteUrl || '').replace(/\/+$/, '');
  const path = pageId ? `${base}/${pageId}${Number(record) > 0 ? `/${Number(record)}` : ''}` : base;
  const params = new URLSearchParams({ design: '1' });
  if (language) params.set('lang', language);
  for (const [key, value] of new URLSearchParams(String(search || ''))) params.append(key, value);
  return `${path}${path.includes('?') ? '&' : '?'}${params}`;
}

function firstValue(values) {
  const value = Array.isArray(values) ? values[0] : values;
  if (value && typeof value === 'object') return String(value.value ?? '');
  return String(value ?? '');
}
