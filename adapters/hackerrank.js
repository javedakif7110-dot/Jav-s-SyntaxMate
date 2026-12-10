(() => {
  'use strict';

  const Base = window.SyntaxMateBaseAdapter;

  class HackerRankAdapter extends Base {
    constructor() {
      super('hackerrank', 'HackerRank');
    }

    matchesHost(hostname) {
      return /(^|\.)hackerrank\.com$/i.test(hostname);
    }

    detectLanguageFromDOM() {
      const selectors = [
        '.select-language .css-1uccc91-singleValue',
        '[data-attr2="lang-select"]',
        '.hr-monaco-editor-wrapper [class*="singleValue"]',
        '#select-lang',
        '.custom-select-wrapper .select2-chosen'
      ];

      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (!el) continue;
        if (el.tagName === 'SELECT' && el.selectedOptions && el.selectedOptions[0]) {
          return el.selectedOptions[0].textContent.trim();
        }
        const text = (el.textContent || '').trim();
        if (text) return text;
      }

      return null;
    }
  }

  window.SyntaxMateAdapters = window.SyntaxMateAdapters || [];
  window.SyntaxMateAdapters.push(new HackerRankAdapter());
})();
