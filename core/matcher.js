(() => {
  'use strict';

  const TOKEN_REGEX = /[A-Za-z_][A-Za-z0-9_]*$/;
  const DIGIT_PREFIX_TOKEN_REGEX = /(?:2ptr|2p|[A-Za-z_][A-Za-z0-9_]*)$/;

  /**
   * Scans C++ source code up to the cursor position and determines
   * whether the cursor sits inside a comment or string/char literal.
   * Linear O(n) pass with zero allocations.
   */
  function isInsideCommentOrString(textBeforeCursor) {
    if (!textBeforeCursor) return false;

    const len = textBeforeCursor.length;
    let inLineComment = false;
    let inBlockComment = false;
    let inDoubleQuote = false;
    let inSingleQuote = false;

    for (let i = 0; i < len; i++) {
      const ch = textBeforeCursor[i];
      const next = i + 1 < len ? textBeforeCursor[i + 1] : '';

      if (inLineComment) {
        if (ch === '\n' || ch === '\r') {
          inLineComment = false;
        }
        continue;
      }

      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          i++;
        }
        continue;
      }

      if (inDoubleQuote) {
        if (ch === '\\') {
          i++;
        } else if (ch === '"') {
          inDoubleQuote = false;
        } else if (ch === '\n') {
          inDoubleQuote = false;
        }
        continue;
      }

      if (inSingleQuote) {
        if (ch === '\\') {
          i++;
        } else if (ch === '\'') {
          inSingleQuote = false;
        } else if (ch === '\n') {
          inSingleQuote = false;
        }
        continue;
      }

      if (ch === '/' && next === '/') {
        inLineComment = true;
        i++;
      } else if (ch === '/' && next === '*') {
        inBlockComment = true;
        i++;
      } else if (ch === '"') {
        inDoubleQuote = true;
      } else if (ch === '\'') {
        inSingleQuote = true;
      }
    }

    return inLineComment || inBlockComment || inDoubleQuote || inSingleQuote;
  }

  /**
   * Extracts the identifier/keyword fragment immediately preceding the cursor
   * on the current line, along with its start column and line indentation.
   */
  function extractTokenContext(lineText, cursorCol) {
    const safeLine = typeof lineText === 'string' ? lineText : '';
    const col = Math.max(0, Math.min(typeof cursorCol === 'number' ? cursorCol : safeLine.length, safeLine.length));
    const beforeCursor = safeLine.slice(0, col);
    const afterCursor = safeLine.slice(col);

    // Do not trigger mid-identifier if cursor is followed immediately by word characters.
    if (/^[A-Za-z0-9_]/.test(afterCursor)) {
      return null;
    }

    const match = beforeCursor.match(DIGIT_PREFIX_TOKEN_REGEX) || beforeCursor.match(TOKEN_REGEX);
    if (!match) {
      return null;
    }

    const token = match[0];
    const startCol = col - token.length;
    const indentMatch = safeLine.match(/^\s*/);
    const lineIndent = indentMatch ? indentMatch[0] : '';

    return {
      token,
      startCol,
      endCol: col,
      lineIndent,
      beforeToken: beforeCursor.slice(0, startCol)
    };
  }

  function scoreEntry(entry, queryLower) {
    const trigger = (entry.trigger || '').toLowerCase();
    const title = (entry.title || '').toLowerCase();
    const aliases = Array.isArray(entry.aliases) ? entry.aliases.map((a) => a.toLowerCase()) : [];

    if (trigger === queryLower) return 1000;
    if (aliases.includes(queryLower)) return 950;

    if (trigger.startsWith(queryLower)) {
      return 850 - Math.min(trigger.length - queryLower.length, 40);
    }

    let bestAliasPrefix = -1;
    for (const alias of aliases) {
      if (alias.startsWith(queryLower)) {
        const s = 760 - Math.min(alias.length - queryLower.length, 40);
        if (s > bestAliasPrefix) bestAliasPrefix = s;
      }
    }
    if (bestAliasPrefix > 0) return bestAliasPrefix;

    if (trigger.includes(queryLower)) {
      return 580 - trigger.indexOf(queryLower);
    }

    for (const alias of aliases) {
      if (alias.includes(queryLower)) {
        return 520;
      }
    }

    if (title.includes(queryLower)) {
      return 450;
    }

    // Subsequence fuzzy match for longer queries (e.g. "pque" -> "priority_queue")
    if (queryLower.length >= 3 && isSubsequence(queryLower, trigger)) {
      return 340;
    }

    return 0;
  }

  function isSubsequence(needle, haystack) {
    let ni = 0;
    for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
      if (needle[ni] === haystack[hi]) ni++;
    }
    return ni === needle.length;
  }

  function matchEntries(query, entries, options = {}) {
    if (!query || !Array.isArray(entries)) return [];
    const q = query.trim().toLowerCase();
    const minLen = typeof options.minTriggerLength === 'number' ? options.minTriggerLength : 2;
    if (q.length < minLen) return [];

    const enabledCategories = options.categories || null;
    const maxSuggestions = typeof options.maxSuggestions === 'number' ? options.maxSuggestions : 10;

    const scored = [];
    for (const entry of entries) {
      if (enabledCategories && enabledCategories[entry.category] === false) {
        continue;
      }
      const score = scoreEntry(entry, q);
      if (score > 0) {
        scored.push({ entry, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.entry.trigger.localeCompare(b.entry.trigger);
    });

    const results = [];
    for (const { entry, score } of scored) {
      if (!Array.isArray(entry.variations)) continue;
      for (let i = 0; i < entry.variations.length; i++) {
        const variation = entry.variations[i];
        results.push({
          entryId: entry.id,
          trigger: entry.trigger,
          title: entry.title,
          category: entry.category,
          description: entry.description,
          example: entry.example || '',
          variationIndex: i,
          code: variation.code,
          label: variation.label || entry.description,
          selectToken: variation.selectToken || null,
          score
        });
        if (results.length >= maxSuggestions) {
          return results;
        }
      }
    }

    return results;
  }

  const api = {
    isInsideCommentOrString,
    extractTokenContext,
    scoreEntry,
    matchEntries
  };

  if (typeof window !== 'undefined') {
    window.SyntaxMateMatcher = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
