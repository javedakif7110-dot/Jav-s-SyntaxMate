(() => {
  'use strict';

  if (window.__syntaxMateBridgeLoaded) return;
  window.__syntaxMateBridgeLoaded = true;

  const REQ_ATTR = 'data-syntaxmate-req';
  const RES_ATTR = 'data-syntaxmate-res';

  function computeLineCol(baseLine, baseStartCol, text, offset) {
    const slice = text.slice(0, Math.max(0, offset));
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

  function findMonacoEditor() {
    if (!window.monaco || !window.monaco.editor || typeof window.monaco.editor.getEditors !== 'function') {
      return null;
    }
    const editors = window.monaco.editor.getEditors();
    if (!editors || !editors.length) return null;

    const activeEl = document.activeElement;
    for (const ed of editors) {
      if (typeof ed.hasTextFocus === 'function' && ed.hasTextFocus()) {
        return ed;
      }
      const dom = typeof ed.getDomNode === 'function' ? ed.getDomNode() : null;
      if (dom && activeEl && dom.contains(activeEl)) {
        return ed;
      }
    }

    for (const ed of editors) {
      const dom = typeof ed.getDomNode === 'function' ? ed.getDomNode() : null;
      if (dom && dom.offsetParent !== null) {
        return ed;
      }
    }
    return editors[0];
  }

  function findAceEditor() {
    const activeEl = document.activeElement;
    let aceEl = activeEl && activeEl.closest ? activeEl.closest('.ace_editor') : null;
    if (!aceEl) {
      aceEl = document.querySelector('.ace_editor.ace_focus') || document.querySelector('.ace_editor');
    }
    if (!aceEl) return null;
    if (aceEl.env && aceEl.env.editor) return { editor: aceEl.env.editor, dom: aceEl };
    if (window.ace && typeof window.ace.edit === 'function') {
      try {
        return { editor: window.ace.edit(aceEl), dom: aceEl };
      } catch (_e) {
        return null;
      }
    }
    return null;
  }

  function findCodeMirror5() {
    const activeEl = document.activeElement;
    let cmEl = activeEl && activeEl.closest ? activeEl.closest('.CodeMirror') : null;
    if (!cmEl) {
      cmEl = document.querySelector('.CodeMirror-focused') || document.querySelector('.CodeMirror');
    }
    if (!cmEl || !cmEl.CodeMirror) return null;
    return { cm: cmEl.CodeMirror, dom: cmEl };
  }

  function findCodeMirror6View() {
    const activeEl = document.activeElement;
    const cmContent = (activeEl && activeEl.closest && activeEl.closest('.cm-content'))
      || document.querySelector('.cm-editor.cm-focused .cm-content')
      || document.querySelector('.cm-editor .cm-content');
    if (!cmContent) return null;

    let node = cmContent;
    while (node) {
      if (node.cmView && node.cmView.view) {
        return { view: node.cmView.view, dom: node.closest('.cm-editor') || cmContent };
      }
      node = node.parentElement;
    }
    return null;
  }

  function isPlainTextareaFocused() {
    const el = document.activeElement;
    if (!el || el.tagName !== 'TEXTAREA') return false;
    if (el.classList.contains('inputarea') || el.classList.contains('ace_text-input')) return false;
    if (el.closest && el.closest('.monaco-editor, .ace_editor, .CodeMirror, .cm-editor')) return false;
    return true;
  }

  function getActiveEditorDescriptor(allowUnfocused = false) {
    if (isPlainTextareaFocused()) {
      return null;
    }

    const activeEl = document.activeElement;

    // Pass 1: Check whichever rich editor currently holds focus
    const monacoEd = findMonacoEditor();
    if (monacoEd) {
      const dom = typeof monacoEd.getDomNode === 'function' ? monacoEd.getDomNode() : null;
      const focused = (typeof monacoEd.hasTextFocus === 'function' && monacoEd.hasTextFocus()) ||
        (dom && activeEl && dom.contains(activeEl));
      if (focused) return { kind: 'monaco', instance: monacoEd };
    }

    const aceFound = findAceEditor();
    if (aceFound) {
      const focused = (typeof aceFound.editor.isFocused === 'function' && aceFound.editor.isFocused()) ||
        (aceFound.dom && activeEl && aceFound.dom.contains(activeEl));
      if (focused) return { kind: 'ace', instance: aceFound.editor, dom: aceFound.dom };
    }

    const cm5Found = findCodeMirror5();
    if (cm5Found) {
      const focused = (typeof cm5Found.cm.hasFocus === 'function' && cm5Found.cm.hasFocus()) ||
        (cm5Found.dom && activeEl && cm5Found.dom.contains(activeEl));
      if (focused) return { kind: 'codemirror5', instance: cm5Found.cm, dom: cm5Found.dom };
    }

    const cm6Found = findCodeMirror6View();
    if (cm6Found) {
      const focused = cm6Found.view.hasFocus || (cm6Found.dom && activeEl && cm6Found.dom.contains(activeEl));
      if (focused) return { kind: 'codemirror6', instance: cm6Found.view, dom: cm6Found.dom };
    }

    if (!allowUnfocused) return null;

    // Pass 2: Unfocused fallback (used by inspect / status reporting)
    if (monacoEd) return { kind: 'monaco', instance: monacoEd };
    if (aceFound) return { kind: 'ace', instance: aceFound.editor, dom: aceFound.dom };
    if (cm5Found) return { kind: 'codemirror5', instance: cm5Found.cm, dom: cm5Found.dom };
    if (cm6Found) return { kind: 'codemirror6', instance: cm6Found.view, dom: cm6Found.dom };

    return null;
  }

  function handleGetState(allowUnfocused = false) {
    const desc = getActiveEditorDescriptor(allowUnfocused);
    if (!desc) {
      return { ok: false, kind: 'none' };
    }

    if (desc.kind === 'monaco') {
      const ed = desc.instance;
      const model = ed.getModel();
      const pos = ed.getPosition();
      if (!model || !pos) return { ok: false, kind: 'monaco' };

      const lineText = model.getLineContent(pos.lineNumber);
      const textBeforeCursor = model.getValueInRange({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: pos.lineNumber,
        endColumn: pos.column
      });
      const languageId = typeof model.getLanguageId === 'function'
        ? model.getLanguageId()
        : (model.getModeId ? model.getModeId() : '');

      let rect = null;
      const dom = ed.getDomNode();
      const vis = ed.getScrolledVisiblePosition(pos);
      if (dom && vis) {
        const domRect = dom.getBoundingClientRect();
        rect = {
          left: domRect.left + vis.left,
          top: domRect.top + vis.top,
          bottom: domRect.top + vis.top + (vis.height || 20),
          height: vis.height || 20,
          editorRect: {
            left: domRect.left,
            top: domRect.top,
            right: domRect.right,
            bottom: domRect.bottom
          }
        };
      }

      return {
        ok: true,
        kind: 'monaco',
        hasFocus: typeof ed.hasTextFocus === 'function' ? ed.hasTextFocus() : true,
        languageId: String(languageId || ''),
        lineNumber: pos.lineNumber - 1,
        cursorCol: pos.column - 1,
        lineText,
        textBeforeCursor,
        rect
      };
    }

    if (desc.kind === 'ace') {
      const ed = desc.instance;
      const session = ed.getSession();
      const pos = ed.getCursorPosition();
      const lineText = session.getLine(pos.row);
      const RangeCtor = ed.getSelectionRange().constructor;
      const textBeforeCursor = session.getTextRange(new RangeCtor(0, 0, pos.row, pos.column));
      const modeObj = session.getMode ? session.getMode() : null;
      const languageId = modeObj && modeObj.$id ? modeObj.$id : '';

      const screenPos = ed.renderer.textToScreenCoordinates(pos.row, pos.column);
      const domRect = desc.dom.getBoundingClientRect();
      const lineHeight = ed.renderer.lineHeight || 18;
      const rect = {
        left: screenPos.pageX - window.scrollX,
        top: screenPos.pageY - window.scrollY,
        bottom: screenPos.pageY - window.scrollY + lineHeight,
        height: lineHeight,
        editorRect: {
          left: domRect.left,
          top: domRect.top,
          right: domRect.right,
          bottom: domRect.bottom
        }
      };

      return {
        ok: true,
        kind: 'ace',
        hasFocus: ed.isFocused(),
        languageId: String(languageId || ''),
        lineNumber: pos.row,
        cursorCol: pos.column,
        lineText,
        textBeforeCursor,
        rect
      };
    }

    if (desc.kind === 'codemirror5') {
      const cm = desc.instance;
      const cursor = cm.getCursor();
      const lineText = cm.getLine(cursor.line);
      const textBeforeCursor = cm.getRange({ line: 0, ch: 0 }, cursor);
      const mode = cm.getOption('mode');
      const languageId = typeof mode === 'string'
        ? mode
        : (mode && mode.name ? `${mode.name}:${mode.mime || ''}` : '');

      const coords = cm.cursorCoords(true, 'window');
      const domRect = desc.dom.getBoundingClientRect();
      const rect = {
        left: coords.left,
        top: coords.top,
        bottom: coords.bottom,
        height: Math.max(18, coords.bottom - coords.top),
        editorRect: {
          left: domRect.left,
          top: domRect.top,
          right: domRect.right,
          bottom: domRect.bottom
        }
      };

      return {
        ok: true,
        kind: 'codemirror5',
        hasFocus: cm.hasFocus(),
        languageId: String(languageId || ''),
        lineNumber: cursor.line,
        cursorCol: cursor.ch,
        lineText,
        textBeforeCursor,
        rect
      };
    }

    if (desc.kind === 'codemirror6') {
      const view = desc.instance;
      const state = view.state;
      const head = state.selection.main.head;
      const line = state.doc.lineAt(head);
      const textBeforeCursor = state.doc.sliceString(0, head);
      const coords = view.coordsAtPos(head);
      const domRect = desc.dom.getBoundingClientRect();

      return {
        ok: true,
        kind: 'codemirror6',
        hasFocus: view.hasFocus,
        languageId: '',
        lineNumber: line.number - 1,
        cursorCol: head - line.from,
        lineText: line.text,
        textBeforeCursor,
        rect: coords ? {
          left: coords.left,
          top: coords.top,
          bottom: coords.bottom,
          height: Math.max(18, coords.bottom - coords.top),
          editorRect: {
            left: domRect.left,
            top: domRect.top,
            right: domRect.right,
            bottom: domRect.bottom
          }
        } : null
      };
    }

    return { ok: false, kind: 'none' };
  }

  function handleInsert(payload) {
    const desc = getActiveEditorDescriptor();
    if (!desc || !payload) return { ok: false };

    if (desc.kind === 'monaco') {
      const ed = desc.instance;
      const pos = ed.getPosition();
      if (!pos) return { ok: false };

      const startColumn = payload.startCol + 1;
      const endColumn = payload.endCol + 1;
      ed.pushUndoStop();
      ed.executeEdits('syntaxmate', [
        {
          range: {
            startLineNumber: pos.lineNumber,
            startColumn,
            endLineNumber: pos.lineNumber,
            endColumn
          },
          text: payload.text,
          forceMoveMarkers: true
        }
      ]);
      ed.pushUndoStop();

      const selStart = computeLineCol(pos.lineNumber, startColumn, payload.text, payload.selStartOffset);
      const selEnd = computeLineCol(pos.lineNumber, startColumn, payload.text, payload.selEndOffset);
      ed.setSelection({
        startLineNumber: selStart.line,
        startColumn: selStart.col,
        endLineNumber: selEnd.line,
        endColumn: selEnd.col
      });
      ed.focus();
      return { ok: true, kind: 'monaco' };
    }

    if (desc.kind === 'ace') {
      const ed = desc.instance;
      const session = ed.getSession();
      const pos = ed.getCursorPosition();
      const RangeCtor = ed.getSelectionRange().constructor;

      session.replace(new RangeCtor(pos.row, payload.startCol, pos.row, payload.endCol), payload.text);
      const selStart = computeLineCol(pos.row, payload.startCol, payload.text, payload.selStartOffset);
      const selEnd = computeLineCol(pos.row, payload.startCol, payload.text, payload.selEndOffset);
      ed.selection.setSelectionRange(new RangeCtor(selStart.line, selStart.col, selEnd.line, selEnd.col));
      ed.focus();
      return { ok: true, kind: 'ace' };
    }

    if (desc.kind === 'codemirror5') {
      const cm = desc.instance;
      const cursor = cm.getCursor();
      cm.operation(() => {
        cm.replaceRange(
          payload.text,
          { line: cursor.line, ch: payload.startCol },
          { line: cursor.line, ch: payload.endCol },
          '+syntaxmate'
        );
        const selStart = computeLineCol(cursor.line, payload.startCol, payload.text, payload.selStartOffset);
        const selEnd = computeLineCol(cursor.line, payload.startCol, payload.text, payload.selEndOffset);
        cm.setSelection(
          { line: selStart.line, ch: selStart.col },
          { line: selEnd.line, ch: selEnd.col }
        );
      });
      cm.focus();
      return { ok: true, kind: 'codemirror5' };
    }

    if (desc.kind === 'codemirror6') {
      const view = desc.instance;
      const state = view.state;
      const head = state.selection.main.head;
      const line = state.doc.lineAt(head);
      const from = line.from + payload.startCol;
      const to = line.from + payload.endCol;
      view.dispatch({
        changes: { from, to, insert: payload.text },
        selection: {
          anchor: from + payload.selStartOffset,
          head: from + payload.selEndOffset
        }
      });
      view.focus();
      return { ok: true, kind: 'codemirror6' };
    }

    return { ok: false };
  }

  function handleInspect() {
    const desc = getActiveEditorDescriptor(true);
    if (!desc) {
      return { ok: true, hasEditor: false, kind: 'none', languageId: '' };
    }
    const state = handleGetState(true);
    return {
      ok: true,
      hasEditor: true,
      kind: desc.kind,
      languageId: state.languageId || ''
    };
  }

  document.addEventListener('syntaxmate:bridge', () => {
    const raw = document.documentElement.getAttribute(REQ_ATTR);
    document.documentElement.removeAttribute(REQ_ATTR);
    if (!raw) return;

    let res = { ok: false };
    try {
      const req = JSON.parse(raw);
      if (req.action === 'getState') {
        res = handleGetState();
      } else if (req.action === 'insert') {
        res = handleInsert(req.payload);
      } else if (req.action === 'inspect') {
        res = handleInspect();
      }
    } catch (err) {
      res = { ok: false, error: err && err.message ? err.message : 'Bridge error' };
    }

    document.documentElement.setAttribute(RES_ATTR, JSON.stringify(res));
  });
})();
