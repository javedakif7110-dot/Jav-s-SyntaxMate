(() => {
  'use strict';

  const Base = window.SyntaxMateBaseAdapter;

  class GeeksforGeeksAdapter extends Base {
    constructor() {
      super('geeksforgeeks', 'GeeksforGeeks');
    }

    matchesHost(hostname) {
      return /(^|\.)geeksforgeeks\.org$/i.test(hostname);
    }

    detectLanguageFromDOM() {
      const selectors = [
        '[class*="language_select"] .dropdown-toggle',
        '[class*="problem_editor"] .dropdown-toggle',
        '[class*="lang-dropdown"]',
        'select[name*="lang"]',
        '.ui.dropdown.selection .text'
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
  window.SyntaxMateAdapters.push(new GeeksforGeeksAdapter());
})();
