(() => {
  'use strict';

  const Base = window.SyntaxMateBaseAdapter;

  class CodeforcesAdapter extends Base {
    constructor() {
      super('codeforces', 'Codeforces');
    }

    matchesHost(hostname) {
      return /(^|\.)codeforces\.com$/i.test(hostname);
    }

    detectLanguageFromDOM() {
      const select = document.querySelector('select[name="programTypeId"]');
      if (select && select.selectedOptions && select.selectedOptions[0]) {
        return select.selectedOptions[0].textContent.trim();
      }
      return null;
    }
  }

  window.SyntaxMateAdapters = window.SyntaxMateAdapters || [];
  window.SyntaxMateAdapters.push(new CodeforcesAdapter());
})();
