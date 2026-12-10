(() => {
  'use strict';

  const Base = window.SyntaxMateBaseAdapter;

  class LeetCodeAdapter extends Base {
    constructor() {
      super('leetcode', 'LeetCode');
    }

    matchesHost(hostname) {
      return /(^|\.)leetcode\.(com|cn)$/i.test(hostname);
    }

    detectLanguageFromDOM() {
      const selectors = [
        '[data-cy="lang-select"]',
        'button[id^="headlessui-listbox-button"]',
        '#editor button[aria-haspopup="listbox"]',
        '.ant-select-selection-item'
      ];

      for (const sel of selectors) {
        const nodes = document.querySelectorAll(sel);
        for (const node of nodes) {
          const text = (node.textContent || '').trim();
          if (/^(c\+\+|python3?|java|javascript|typescript|c#|go|rust|kotlin|swift|ruby|scala|dart|c)$/i.test(text)) {
            return text;
          }
        }
      }

      // Check Monaco data-mode-id attribute if exposed on DOM
      const monacoLangEl = document.querySelector('.monaco-editor [data-mode-id], [data-mode-id]');
      if (monacoLangEl) {
        return monacoLangEl.getAttribute('data-mode-id');
      }

      return null;
    }
  }

  window.SyntaxMateAdapters = window.SyntaxMateAdapters || [];
  window.SyntaxMateAdapters.push(new LeetCodeAdapter());
})();
