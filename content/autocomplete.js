(() => {
  'use strict';

  class AutocompleteController {
    constructor({ adapter, syntaxEngine, popupUI, insertionEngine, getSettings }) {
      this.adapter = adapter;
      this.syntaxEngine = syntaxEngine;
      this.popupUI = popupUI;
      this.insertionEngine = insertionEngine;
      this.getSettings = getSettings;

      this.currentSession = null; // { state, tokenCtx, suggestions }
      this.dismissedSignature = null;
      this.evalTimer = null;
      this.boundOnKeyDown = this.onKeyDown.bind(this);
      this.boundOnKeyUp = this.onKeyUp.bind(this);
      this.boundOnInput = this.onInput.bind(this);
      this.boundOnMouseDown = this.onMouseDown.bind(this);
      this.boundOnScrollOrResize = this.onScrollOrResize.bind(this);
    }

    start() {
      window.addEventListener('keydown', this.boundOnKeyDown, true);
      window.addEventListener('keyup', this.boundOnKeyUp, true);
      window.addEventListener('input', this.boundOnInput, true);
      window.addEventListener('mousedown', this.boundOnMouseDown, true);
      window.addEventListener('scroll', this.boundOnScrollOrResize, true);
      window.addEventListener('resize', this.boundOnScrollOrResize, true);
    }

    destroy() {
      if (this.evalTimer) clearTimeout(this.evalTimer);
      window.removeEventListener('keydown', this.boundOnKeyDown, true);
      window.removeEventListener('keyup', this.boundOnKeyUp, true);
      window.removeEventListener('input', this.boundOnInput, true);
      window.removeEventListener('mousedown', this.boundOnMouseDown, true);
      window.removeEventListener('scroll', this.boundOnScrollOrResize, true);
      window.removeEventListener('resize', this.boundOnScrollOrResize, true);
      this.popupUI.hide();
    }

    isAcceptKey(e, settings) {
      const mode = settings.acceptKey || 'both';
      if (e.key === 'Enter' && (mode === 'both' || mode === 'enter')) return true;
      if (e.key === 'Tab' && (mode === 'both' || mode === 'tab')) return true;
      return false;
    }

    onKeyDown(e) {
      const settings = this.getSettings();
      if (!settings.enabled) {
        if (this.popupUI.isVisible()) this.hidePopup();
        return;
      }

      if (this.popupUI.isVisible()) {
        // Never intercept modified shortcuts (e.g. Ctrl+Enter submit)
        if (e.ctrlKey || e.metaKey || e.altKey) {
          return;
        }

        if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          this.popupUI.moveSelection(1);
          return;
        }

        if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          this.popupUI.moveSelection(-1);
          return;
        }

        if (this.isAcceptKey(e, settings)) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          this.acceptSelection(this.popupUI.getSelectedSuggestion());
          return;
        }

        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          this.dismissCurrent();
          return;
        }
      }
    }

    onInput() {
      this.scheduleEvaluate(12);
    }

    onKeyUp(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['Shift', 'Control', 'Alt', 'Meta', 'Escape', 'Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'CapsLock'].includes(e.key)) {
        return;
      }
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
        this.hidePopup();
        return;
      }
      this.scheduleEvaluate(15);
    }

    onMouseDown(e) {
      const popupRoot = document.getElementById('syntaxmate-popup-root');
      if (popupRoot && popupRoot.contains(e.target)) {
        return;
      }
      if (this.popupUI.isVisible()) {
        this.hidePopup();
      }
    }

    onScrollOrResize() {
      if (this.popupUI.isVisible()) {
        this.hidePopup();
      }
    }

    scheduleEvaluate(delayMs = 15) {
      if (this.evalTimer) clearTimeout(this.evalTimer);
      this.evalTimer = setTimeout(() => {
        this.evaluate();
      }, delayMs);
    }

    evaluate() {
      const settings = this.getSettings();
      if (!settings.enabled) {
        this.hidePopup();
        return;
      }

      const state = this.adapter.getEditorState();
      if (!state || !state.ok || !state.hasFocus) {
        this.hidePopup();
        return;
      }

      const langInfo = this.adapter.detectLanguage(state);
      if (!langInfo.isCpp) {
        this.hidePopup();
        return;
      }

      const matchResult = this.syntaxEngine.querySuggestions(state, settings);
      if (!matchResult || !matchResult.suggestions.length) {
        this.dismissedSignature = null;
        this.hidePopup();
        return;
      }

      const sig = `${state.lineNumber}:${matchResult.tokenCtx.startCol}:${matchResult.tokenCtx.token}`;
      if (this.dismissedSignature === sig) {
        return;
      }
      this.dismissedSignature = null;

      this.currentSession = {
        state,
        tokenCtx: matchResult.tokenCtx,
        suggestions: matchResult.suggestions
      };

      this.popupUI.show(matchResult.suggestions, state.rect, settings);
    }

    acceptSelection(suggestion) {
      if (!suggestion || !this.currentSession) {
        this.hidePopup();
        return false;
      }

      const { state, tokenCtx } = this.currentSession;
      const payload = this.insertionEngine.buildInsertionPayload(suggestion, tokenCtx);
      const inserted = this.adapter.insertText(state, payload);

      this.hidePopup();
      // Suppress immediate re-trigger on the inserted token
      this.dismissedSignature = '__just_inserted__';
      setTimeout(() => {
        if (this.dismissedSignature === '__just_inserted__') {
          this.dismissedSignature = null;
        }
      }, 150);

      return inserted;
    }

    dismissCurrent() {
      if (this.currentSession) {
        const { state, tokenCtx } = this.currentSession;
        this.dismissedSignature = `${state.lineNumber}:${tokenCtx.startCol}:${tokenCtx.token}`;
      }
      this.hidePopup();
    }

    hidePopup() {
      this.currentSession = null;
      this.popupUI.hide();
    }
  }

  window.SyntaxMateAutocompleteController = AutocompleteController;
})();
