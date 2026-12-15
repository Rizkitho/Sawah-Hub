'use client';
import { useEffect } from 'react';
import { toArabic } from '@/lib/ar-dict';

// Mounted only when the language is Arabic. Translates every English interface string on the page
// (text, placeholders, tooltips, labels) and keeps doing so as the page changes.
// User content is left as typed: anything inside an element with translate="no" is skipped.
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT']);
const ATTRS = ['placeholder', 'title', 'aria-label'] as const;

function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName) || e.getAttribute('translate') === 'no' || (e as HTMLElement).isContentEditable) return true;
  }
  return false;
}

function translateText(node: Text) {
  const v = node.nodeValue;
  if (!v || !/[A-Za-z]/.test(v) || skipped(node.parentElement)) return;
  const ar = toArabic(v);
  if (ar !== null && ar !== v) node.nodeValue = ar;
}
function translateAttrs(el: Element) {
  if (skipped(el)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && /[A-Za-z]/.test(v)) { const ar = toArabic(v); if (ar !== null && ar !== v) el.setAttribute(a, ar); }
  }
  if (el instanceof HTMLInputElement && (el.type === 'submit' || el.type === 'button') && el.value) {
    const ar = toArabic(el.value); if (ar !== null && ar !== el.value) el.value = ar;
  }
}
function translateTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return translateText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  translateAttrs(root as Element);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) translateText(n as Text); else translateAttrs(n as Element);
  }
}

export function ArabicDom() {
  useEffect(() => {
    const run = () => { translateTree(document.body); const t = toArabic(document.title); if (t) document.title = t; };
    run();
    document.documentElement.classList.add('ar-ready');
    const obs = new MutationObserver((muts) => {
      obs.disconnect();
      if (document.documentElement.lang !== 'ar') return; // switched to English: stop translating
      for (const m of muts) {
        if (m.type === 'characterData') translateText(m.target as Text);
        else if (m.type === 'attributes') translateAttrs(m.target as Element);
        else m.addedNodes.forEach(translateTree);
      }
      observe();
    });
    const observe = () => obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
    observe();
    return () => obs.disconnect();
  }, []);
  return null;
}
