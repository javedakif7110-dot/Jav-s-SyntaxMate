(() => {
  'use strict';

  /**
   * Formats a suggestion snippet with the current line's indentation and computes
   * relative selection offsets so editors can select the placeholder token (e.g., `name`, `x`).
   */
  function buildInsertionPayload(suggestion, tokenCtx) {
    const rawCode = suggestion && suggestion.code ? String(suggestion.code) : '';
    const indent = (tokenCtx && tokenCtx.lineIndent) || '';

    const lines = rawCode.split('\n');
    const formattedCode = lines.length > 1
      ? lines.map((line, idx) => (idx === 0 ? line : indent + line)).join('\n')
      : rawCode;

    let selStartOffset = formattedCode.length;
    let selEndOffset = formattedCode.length;

    if (suggestion && suggestion.selectToken) {
      const token = suggestion.selectToken;
      // Find whole-word match where possible so we don't highlight inside a keyword
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const wordRegex = new RegExp(`\\b${escaped}\\b`);
      const match = formattedCode.match(wordRegex);
      if (match && typeof match.index === 'number') {
        selStartOffset = match.index;
        selEndOffset = match.index + token.length;
      }
    }

    return {
      text: formattedCode,
      startCol: tokenCtx.startCol,
      endCol: tokenCtx.endCol,
      selStartOffset,
      selEndOffset
    };
  }

  /**
   * Computes final line/column cursor coordinates for multi-line insertions.
   */
  function computeLineColFromOffset(baseLine, baseStartCol, insertedText, offset) {
    const slice = insertedText.slice(0, Math.max(0, offset));
    const parts = slice.split('\n');
    if (parts.length === 1) {
      return {
        line: baseLine,
        col: baseStartCol + parts[0].length
      };
    }
    return {
      line: baseLine + parts.length - 1,
      col: parts[parts.length - 1].length
    };
  }

  /**
   * Inserts formatted snippet into a standard HTMLTextAreaElement while preserving
   * surrounding code and updating selection/cursor.
   */
  function insertIntoTextarea(textarea, lineNumber, payload) {
    if (!textarea) return false;
    const value = textarea.value || '';
    const lines = value.split('\n');
    let lineStartAbs = 0;
    for (let i = 0; i < lineNumber && i < lines.length; i++) {
      lineStartAbs += lines[i].length + 1;
    }

    const replaceStart = lineStartAbs + payload.startCol;
    const replaceEnd = lineStartAbs + payload.endCol;

    textarea.focus();
    if (typeof textarea.setRangeText === 'function') {
      textarea.setRangeText(
        payload.text,
        replaceStart,
        replaceEnd,
        'end'
      );
      textarea.setSelectionRange(
        replaceStart + payload.selStartOffset,
        replaceStart + payload.selEndOffset
      );
    } else {
      textarea.value =
        value.slice(0, replaceStart) +
        payload.text +
        value.slice(replaceEnd);
      textarea.selectionStart = replaceStart + payload.selStartOffset;
      textarea.selectionEnd = replaceStart + payload.selEndOffset;
    }

    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  const api = {
    buildInsertionPayload,
    computeLineColFromOffset,
    insertIntoTextarea
  };

  if (typeof window !== 'undefined') {
    window.SyntaxMateInsertion = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
