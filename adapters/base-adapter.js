(() => {
  'use strict';

  const REQ_ATTR = 'data-syntaxmate-req';
  const RES_ATTR = 'data-syntaxmate-res';

  class BasePlatformAdapter {
    constructor(platformId, platformName) {
      this.platformId = platformId;
      this.platformName = platformName;
    }

    matchesHost(_hostname) {
      return false;
    }

    /**
     * Synchronous RPC call into the MAIN world page bridge.
     */
    callBridge(action, payload = null) {
      try {
        document.documentElement.setAttribute(REQ_ATTR, JSON.stringify({ action, payload }));
        document.dispatchEvent(new CustomEvent('syntaxmate:bridge'));
        const raw = document.documentElement.getAttribute(RES_ATTR);
        document.documentElement.removeAttribute(RES_ATTR);
        if (!raw) return null;
        return JSON.parse(raw);
      } catch (_e) {
        return null;
      }
    }

    /**
     * Checks if the active element is a standard textarea or contenteditable fallback.
     */
    getFallbackTextarea() {
      const el = document.activeElement;
      if (el && el.tagName === 'TEXTAREA' && !el.classList.contains('inputarea')) {
        return el;
      }
      return null;
    }

    getTextareaState(textarea) {
      const pos = textarea.selectionStart || 0;
      const val = textarea.value || '';
      const textBeforeCursor = val.slice(0, pos);
      const lastNewline = textBeforeCursor.lastIndexOf('\n');
      const lineNumber = textBeforeCursor.split('\n').length - 1;
      const cursorCol = pos - (lastNewline + 1);
      const nextNewline = val.indexOf('\n', pos);
      const lineText = val.slice(lastNewline + 1, nextNewline === -1 ? val.length : nextNewline);

      const rect = this.measureTextareaCaret(textarea, pos);
      return {
        ok: true,
        kind: 'textarea',
        hasFocus: document.activeElement === textarea,
        languageId: '',
        lineNumber,
        cursorCol,
        lineText,
        textBeforeCursor,
        rect
      };
    }

    measureTextareaCaret(textarea, pos) {
      const taRect = textarea.getBoundingClientRect();
      const style = window.getComputedStyle(textarea);
      const mirror = document.createElement('div');
      const props = [
        'boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
        'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
        'fontStyle', 'fontVariant', 'fontWeight', 'fontSize', 'lineHeight', 'fontFamily',
        'letterSpacing', 'wordSpacing', 'tabSize', 'whiteSpace'
      ];
      mirror.style.position = 'fixed';
      mirror.style.visibility = 'hidden';
      mirror.style.top = '-9999px';
      mirror.style.left = '-9999px';
      mirror.style.overflow = 'hidden';
      for (const prop of props) {
        mirror.style[prop] = style[prop];
      }
      mirror.style.whiteSpace = 'pre-wrap';
      mirror.style.wordWrap = 'break-word';

      mirror.textContent = (textarea.value || '').slice(0, pos);
      const marker = document.createElement('span');
      marker.textContent = '\u200b';
      mirror.appendChild(marker);
      document.body.appendChild(mirror);

      const markerOffsetLeft = marker.offsetLeft;
      const markerOffsetTop = marker.offsetTop;
      const lineH = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4 || 20;
      document.body.removeChild(mirror);

      const left = Math.min(taRect.right - 20, taRect.left + markerOffsetLeft - textarea.scrollLeft);
      const top = Math.min(taRect.bottom - lineH, taRect.top + markerOffsetTop - textarea.scrollTop);
      return {
        left,
        top,
        bottom: top + lineH,
        height: lineH,
        editorRect: {
          left: taRect.left,
          top: taRect.top,
          right: taRect.right,
          bottom: taRect.bottom
        }
      };
    }

    getEditorState() {
      const bridgeState = this.callBridge('getState');
      if (bridgeState && bridgeState.ok) {
        return bridgeState;
      }

      const ta = this.getFallbackTextarea();
      if (ta) {
        return this.getTextareaState(ta);
      }

      return null;
    }

    insertText(state, payload) {
      if (!state || !payload) return false;
      if (state.kind === 'textarea') {
        const ta = this.getFallbackTextarea();
        if (!ta || !window.SyntaxMateInsertion) return false;
        return window.SyntaxMateInsertion.insertIntoTextarea(ta, state.lineNumber, payload);
      }

      const res = this.callBridge('insert', payload);
      return Boolean(res && res.ok);
    }

    isCppLanguageId(langId) {
      if (!langId) return false;
      const lower = String(langId).toLowerCase();
      return (
        lower === 'cpp' ||
        lower === 'c++' ||
        lower.includes('c_cpp') ||
        lower.includes('c++src') ||
        lower === 'text/x-c++src' ||
        lower.includes('g++') ||
        lower.includes('clang++')
      );
    }

    detectLanguageFromDOM() {
      return null;
    }

    detectLanguage(editorState = null) {
      const state = editorState || this.callBridge('inspect');
      const langId = state && state.languageId ? state.languageId : '';

      if (langId) {
        if (this.isCppLanguageId(langId)) {
          return { isCpp: true, detectedLanguage: 'C++', confidence: 'high' };
        }
        // CodeMirror clike mode can be C, C++, or Java; verify with DOM selector
        if (!langId.toLowerCase().includes('clike')) {
          return { isCpp: false, detectedLanguage: langId, confidence: 'high' };
        }
      }

      const domLang = this.detectLanguageFromDOM();
      if (domLang) {
        const isCpp = /(^|\b)(c\+\+|cpp|g\+\+|gnu\s*g\+\+|clang\+\+)(\b|$)/i.test(domLang);
        return { isCpp, detectedLanguage: domLang, confidence: 'medium' };
      }

      // If no language indicator exists yet (e.g. generic textarea), allow C++ if user is typing C++
      const ta = this.getFallbackTextarea();
      if (ta) {
        return { isCpp: true, detectedLanguage: 'C++ (Default)', confidence: 'low' };
      }

      return { isCpp: false, detectedLanguage: 'Unknown', confidence: 'unknown' };
    }

    hasEditorElement() {
      return Boolean(
        document.querySelector('.monaco-editor, .ace_editor, .CodeMirror, .cm-editor') ||
        this.getFallbackTextarea()
      );
    }

    getCompatibilityStatus() {
      const bridgeInfo = this.callBridge('inspect');
      const hasEditor = Boolean((bridgeInfo && bridgeInfo.hasEditor) || this.hasEditorElement());
      const editorKind = (bridgeInfo && bridgeInfo.hasEditor && bridgeInfo.kind)
        ? bridgeInfo.kind
        : (this.getFallbackTextarea() ? 'textarea' : 'none');

      if (!hasEditor) {
        return {
          platformId: this.platformId,
          platformName: this.platformName,
          supported: true,
          ready: false,
          editorKind: 'none',
          isCpp: false,
          detectedLanguage: 'N/A',
          message: `Open a coding problem editor on ${this.platformName} to activate Jav's SyntaxMate.`
        };
      }

      if (editorKind === 'none') {
        return {
          platformId: this.platformId,
          platformName: this.platformName,
          supported: true,
          ready: false,
          editorKind: 'unsupported',
          isCpp: false,
          detectedLanguage: 'Unknown',
          message: `Editor detected on ${this.platformName}, but its editor API could not be attached. Try focusing inside the code area.`
        };
      }

      const langInfo = this.detectLanguage(bridgeInfo);
      if (!langInfo.isCpp) {
        return {
          platformId: this.platformId,
          platformName: this.platformName,
          supported: true,
          ready: false,
          editorKind,
          isCpp: false,
          detectedLanguage: langInfo.detectedLanguage,
          message: `Paused: ${langInfo.detectedLanguage} detected. Switch editor language to C++ for Jav's SyntaxMate suggestions.`
        };
      }

      return {
        platformId: this.platformId,
        platformName: this.platformName,
        supported: true,
        ready: true,
        editorKind,
        isCpp: true,
        detectedLanguage: langInfo.detectedLanguage,
        message: `Active on ${this.platformName} (${editorKind} • ${langInfo.detectedLanguage}).`
      };
    }
  }

  window.SyntaxMateBaseAdapter = BasePlatformAdapter;
})();
