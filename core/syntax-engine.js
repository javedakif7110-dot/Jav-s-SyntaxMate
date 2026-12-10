(() => {
  'use strict';

  class SyntaxEngine {
    constructor(matcher) {
      this.matcher = matcher || (typeof window !== 'undefined' ? window.SyntaxMateMatcher : null);
      this.databases = new Map();
      this.activeLanguage = 'cpp';
    }

    registerDatabase(language, db) {
      if (!language || !db || !Array.isArray(db.entries)) {
        throw new Error('Invalid syntax database payload');
      }
      const categoryMap = new Map();
      for (const cat of db.categories || []) {
        categoryMap.set(cat.id, cat);
      }
      this.databases.set(language, {
        version: db.version || '1.0.0',
        language,
        categories: db.categories || [],
        categoryMap,
        entries: db.entries
      });
    }

    async loadDatabase(language = 'cpp', urlOverride = null) {
      if (this.databases.has(language)) {
        return this.databases.get(language);
      }
      const dbPath = `database/${language}-syntax.json`;
      const url = urlOverride || (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL
        ? chrome.runtime.getURL(dbPath)
        : dbPath);

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to load syntax database (${response.status})`);
      }
      const data = await response.json();
      this.registerDatabase(language, data);
      return this.databases.get(language);
    }

    setLanguage(language) {
      this.activeLanguage = language || 'cpp';
    }

    getDatabase(language = this.activeLanguage) {
      return this.databases.get(language) || null;
    }

    getStats(language = this.activeLanguage) {
      const db = this.getDatabase(language);
      if (!db) return { entryCount: 0, variationCount: 0, categoryCount: 0 };
      let variationCount = 0;
      for (const entry of db.entries) {
        variationCount += Array.isArray(entry.variations) ? entry.variations.length : 0;
      }
      return {
        entryCount: db.entries.length,
        variationCount,
        categoryCount: db.categories.length
      };
    }

    getCategoryMeta(categoryId, language = this.activeLanguage) {
      const db = this.getDatabase(language);
      if (!db) return { id: categoryId, label: categoryId, shortLabel: categoryId };
      return db.categoryMap.get(categoryId) || { id: categoryId, label: categoryId, shortLabel: categoryId };
    }

    /**
     * Queries autocomplete suggestions for an editor state snapshot.
     * Returns null when typing inside a comment/string or when no token is active.
     */
    querySuggestions(editorState, settings = {}) {
      const language = settings.language || this.activeLanguage;
      const db = this.getDatabase(language);
      if (!db || !this.matcher || !editorState) return null;

      if (this.matcher.isInsideCommentOrString(editorState.textBeforeCursor)) {
        return null;
      }

      const tokenCtx = this.matcher.extractTokenContext(editorState.lineText, editorState.cursorCol);
      if (!tokenCtx) return null;

      const minLen = typeof settings.minTriggerLength === 'number' ? settings.minTriggerLength : 2;
      if (tokenCtx.token.length < minLen) return null;

      const suggestions = this.matcher.matchEntries(tokenCtx.token, db.entries, {
        categories: settings.categories,
        minTriggerLength: minLen,
        maxSuggestions: typeof settings.maxSuggestions === 'number' ? settings.maxSuggestions : 10
      });

      if (!suggestions.length) return null;

      const enriched = suggestions.map((item) => ({
        ...item,
        categoryMeta: this.getCategoryMeta(item.category, language)
      }));

      return {
        tokenCtx,
        suggestions: enriched
      };
    }

    /**
     * Searches entries directly for the extension dashboard syntax library.
     */
    searchLibrary(query = '', categoryId = 'all', language = this.activeLanguage) {
      const db = this.getDatabase(language);
      if (!db) return [];

      const q = (query || '').trim().toLowerCase();
      const filtered = db.entries.filter((entry) => {
        if (categoryId && categoryId !== 'all' && entry.category !== categoryId) {
          return false;
        }
        if (!q) return true;
        if (entry.trigger.toLowerCase().includes(q)) return true;
        if ((entry.title || '').toLowerCase().includes(q)) return true;
        if ((entry.description || '').toLowerCase().includes(q)) return true;
        if (Array.isArray(entry.aliases) && entry.aliases.some((a) => a.toLowerCase().includes(q))) return true;
        if (Array.isArray(entry.variations) && entry.variations.some((v) =>
          v.code.toLowerCase().includes(q) || (v.label || '').toLowerCase().includes(q)
        )) return true;
        return false;
      });

      if (!q || !this.matcher) return filtered;

      return filtered.sort((a, b) => {
        const sa = this.matcher.scoreEntry(a, q);
        const sb = this.matcher.scoreEntry(b, q);
        if (sb !== sa) return sb - sa;
        return a.trigger.localeCompare(b.trigger);
      });
    }
  }

  if (typeof window !== 'undefined') {
    window.SyntaxMateEngine = SyntaxEngine;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SyntaxEngine;
  }
})();
