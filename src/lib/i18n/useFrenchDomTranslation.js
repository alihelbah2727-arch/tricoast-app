import { useLayoutEffect } from 'react';
import { useLanguage } from '@/lib/LanguageContext';
import { labelFr, hasLabelFr } from '@/lib/i18n/labelTable';

/**
 * French coverage for a screen whose wording lives directly in its markup.
 *
 * The Quote Builder is assembled from a hundred components that each write
 * their own English labels, and only some of them call label(). This hook
 * finishes the job for that one screen: while the interface language is French
 * it translates the text nodes and the user-facing attributes (placeholder,
 * title, aria-label) it finds, using the reviewed wording in the label tables.
 *
 * It is display-only — nothing is stored, saved or sent translated — and it is
 * deliberately conservative:
 *  - only exact matches from the tables are replaced, so customer names, notes,
 *    prices and line-item wording the user typed are left untouched;
 *  - inputs, text areas, rich-text editors and anything marked data-no-fr are
 *    never touched;
 *  - work is done in the mutation callback, before the browser paints, so no
 *    English flashes through on re-render.
 */
const SKIP_SELECTOR = 'script, style, code, pre, textarea, input, [contenteditable="true"], .ql-editor, [data-no-fr]';
const ATTRS = ['placeholder', 'title', 'aria-label'];
const MAX_LENGTH = 160;

function isSkipped(el) {
  return !!(el && el.closest && el.closest(SKIP_SELECTOR));
}

/** True when this exact string has reviewed French wording that differs from it. */
function frenchFor(text) {
  if (!text || text.length > MAX_LENGTH) return null;
  if (!hasLabelFr(text)) return null;
  const fr = labelFr(text);
  if (!fr || fr === text) return null;
  // Never chain translations: if the French wording is itself an English key,
  // leave it alone rather than replacing it again.
  if (hasLabelFr(fr) && labelFr(fr) !== fr) return null;
  return fr;
}

function translateTextNode(node) {
  if (!node || node.nodeType !== 3) return;
  if (isSkipped(node.parentElement)) return;
  const raw = node.nodeValue;
  if (!raw) return;
  const text = raw.trim();
  const fr = frenchFor(text);
  if (!fr) return;
  const start = raw.indexOf(text);
  node.nodeValue = raw.slice(0, start) + fr + raw.slice(start + text.length);
}

function translateAttribute(el, name) {
  if (!el || el.nodeType !== 1 || !el.getAttribute) return;
  if (isSkipped(el)) return;
  const value = el.getAttribute(name);
  if (!value) return;
  const fr = frenchFor(value.trim());
  if (!fr) return;
  el.setAttribute(name, fr);
}

function translateElement(el) {
  if (!el || el.nodeType !== 1 || isSkipped(el)) return;
  ATTRS.forEach((name) => translateAttribute(el, name));

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (!isSkipped(node.parentElement)) translateTextNode(node);
    node = walker.nextNode();
  }

  el.querySelectorAll(ATTRS.map((name) => `[${name}]`).join(',')).forEach((child) => {
    ATTRS.forEach((name) => translateAttribute(child, name));
  });
}

function translateNode(node) {
  if (!node) return;
  if (node.nodeType === 3) translateTextNode(node);
  else if (node.nodeType === 1) translateElement(node);
}

export default function useFrenchDomTranslation(enabled = true) {
  const { lang } = useLanguage();

  // Layout effect: the first pass lands before the browser paints, so the screen
  // never flashes its English wording before the French one replaces it.
  useLayoutEffect(() => {
    if (!enabled || lang !== 'fr' || typeof document === 'undefined') return undefined;

    translateElement(document.body);

    const observer = new MutationObserver((records) => {
      records.forEach((record) => {
        if (record.type === 'characterData') translateTextNode(record.target);
        else if (record.type === 'attributes') translateAttribute(record.target, record.attributeName);
        else if (record.type === 'childList') record.addedNodes.forEach(translateNode);
      });
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });

    return () => observer.disconnect();
  }, [lang, enabled]);
}