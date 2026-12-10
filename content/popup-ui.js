(() => {
  'use strict';

  const CPP_KEYWORDS = new Set([
    'for', 'while', 'do', 'if', 'else', 'switch', 'case', 'default', 'break',
    'continue', 'return', 'class', 'struct', 'public', 'private', 'protected',
    'void', 'const', 'auto', 'true', 'false', 'nullptr', 'new', 'delete'
  ]);

  const CPP_TYPES = new Set([
    'int', 'char', 'string', 'long', 'double', 'float', 'bool', 'size_t'
  ]);

  const CPP_STL = new Set([
    'vector', 'array', 'pair', 'tuple', 'stack', 'queue', 'deque',
    'priority_queue', 'list', 'forward_list', 'map', 'unordered_map',
    'multimap', 'set', 'unordered_set', 'multiset', 'greater', 'less',
    'ListNode', 'TreeNode', 'sort', 'stable_sort', 'reverse', 'min', 'max',
    'min_element', 'max_element', 'lower_bound', 'upper_bound', 'binary_search',
    'accumulate', 'count', 'count_if', 'find', 'find_if', 'next_permutation',
    'unique', 'distance', 'make_pair', 'make_tuple', 'get', 'to_string',
    'stoi', 'stoll', 'push_back', 'emplace_back', 'pop_back', 'push_front',
    'pop_front', 'push', 'pop', 'top', 'front', 'back', 'insert', 'erase',
    'empty', 'size', 'length', 'substr', 'resize', 'fill', 'begin', 'end',
    'rbegin', 'rend', 'equal_range', 'splice', 'insert_after', 'reserve'
  ]);

  function appendHighlightedCode(container, code) {
    // Collapse multi-line snippets for compact list display while keeping preview readable
    const singleLine = code.replace(/\s*\n\s*/g, ' ');
    const tokenRegex = /\/\/.*|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?(?:LL|ll)?\b|[<>{}()[\];,.:+\-*/=&|!]+|\s+/g;

    let match;
    let lastIndex = 0;
    while ((match = tokenRegex.exec(singleLine)) !== null) {
      if (match.index > lastIndex) {
        container.appendChild(document.createTextNode(singleLine.slice(lastIndex, match.index)));
      }
      const tok = match[0];
      lastIndex = tokenRegex.lastIndex;

      if (/^\s+$/.test(tok)) {
        container.appendChild(document.createTextNode(tok));
        continue;
      }

      const span = document.createElement('span');
      if (tok.startsWith('//')) {
        span.className = 'sm-tok-comment';
      } else if (tok.startsWith('"') || tok.startsWith('\'')) {
        span.className = 'sm-tok-str';
      } else if (/^\d/.test(tok)) {
        span.className = 'sm-tok-num';
      } else if (CPP_KEYWORDS.has(tok)) {
        span.className = 'sm-tok-kw';
      } else if (CPP_TYPES.has(tok)) {
        span.className = 'sm-tok-type';
      } else if (CPP_STL.has(tok)) {
        span.className = 'sm-tok-stl';
      } else if (/^[<>{}()[\];,.:+\-*/=&|!]+$/.test(tok)) {
        span.className = 'sm-tok-op';
      }
      span.textContent = tok;
      container.appendChild(span);
    }

    if (lastIndex < singleLine.length) {
      container.appendChild(document.createTextNode(singleLine.slice(lastIndex)));
    }
  }

  class AutocompletePopupUI {
    constructor({ onSelect }) {
      this.onSelect = onSelect;
      this.root = null;
      this.headerTitleEl = null;
      this.catBadgeEl = null;
      this.countEl = null;
      this.listEl = null;
      this.detailLabelEl = null;
      this.detailDescEl = null;
      this.footerKeysEl = null;

      this.suggestions = [];
      this.activeIndex = 0;
      this.visible = false;
      this.audioCtx = null;
    }

    ensureMounted() {
      if (this.root && document.body.contains(this.root)) return;

      const root = document.createElement('div');
      root.id = 'syntaxmate-popup-root';
      root.setAttribute('role', 'listbox');
      root.setAttribute('aria-label', "Jav's SyntaxMate C++ suggestions");

      const header = document.createElement('div');
      header.className = 'sm-header';

      const headerLeft = document.createElement('div');
      headerLeft.className = 'sm-header-left';

      const dot = document.createElement('span');
      dot.className = 'sm-brand-dot';

      this.headerTitleEl = document.createElement('span');
      this.headerTitleEl.className = 'sm-title';

      this.catBadgeEl = document.createElement('span');
      this.catBadgeEl.className = 'sm-cat-badge';

      headerLeft.append(dot, this.headerTitleEl, this.catBadgeEl);

      this.countEl = document.createElement('span');
      this.countEl.className = 'sm-count';

      header.append(headerLeft, this.countEl);

      this.listEl = document.createElement('ul');
      this.listEl.className = 'sm-list';

      const detail = document.createElement('div');
      detail.className = 'sm-detail';

      this.detailLabelEl = document.createElement('div');
      this.detailLabelEl.className = 'sm-detail-label';

      this.detailDescEl = document.createElement('div');
      this.detailDescEl.className = 'sm-detail-desc';

      detail.append(this.detailLabelEl, this.detailDescEl);

      const footer = document.createElement('div');
      footer.className = 'sm-footer';

      this.footerKeysEl = document.createElement('div');
      this.footerKeysEl.className = 'sm-footer-keys';

      const brandTag = document.createElement('span');
      brandTag.className = 'sm-brand-tag';
      brandTag.textContent = "Jav's SyntaxMate";

      footer.append(this.footerKeysEl, brandTag);

      root.append(header, this.listEl, detail, footer);

      // Keep focus inside editor when clicking popup
      root.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });

      document.body.appendChild(root);
      this.root = root;
    }

    isVisible() {
      return this.visible;
    }

    getSelectedSuggestion() {
      if (!this.suggestions.length) return null;
      return this.suggestions[this.activeIndex] || this.suggestions[0];
    }

    playSubtleSound(soundEnabled) {
      if (!soundEnabled) return;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!this.audioCtx) {
          this.audioCtx = new AudioCtx();
        }
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(680, this.audioCtx.currentTime);
        gain.gain.setValueAtTime(0.02, this.audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, this.audioCtx.currentTime + 0.04);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start();
        osc.stop(this.audioCtx.currentTime + 0.045);
      } catch (_e) {
        // Ignore audio restrictions
      }
    }

    show(suggestions, rect, settings = {}) {
      if (!Array.isArray(suggestions) || !suggestions.length) {
        this.hide();
        return;
      }

      this.ensureMounted();
      const wasVisible = this.visible;
      this.suggestions = suggestions;
      this.activeIndex = 0;
      this.visible = true;

      this.renderList(settings);
      this.updateDetail();
      this.renderFooter(settings);
      this.position(rect, settings);

      this.root.classList.add('sm-visible');
      if (!wasVisible) {
        this.playSubtleSound(Boolean(settings.soundEnabled));
      }
    }

    renderList(_settings) {
      this.listEl.textContent = '';

      this.suggestions.forEach((item, idx) => {
        const li = document.createElement('li');
        li.className = idx === this.activeIndex ? 'sm-item sm-active' : 'sm-item';
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', idx === this.activeIndex ? 'true' : 'false');

        const num = document.createElement('span');
        num.className = 'sm-index';
        num.textContent = `${idx + 1}.`;

        const code = document.createElement('code');
        code.className = 'sm-code';
        appendHighlightedCode(code, item.code);

        const pill = document.createElement('span');
        pill.className = 'sm-enter-pill';
        pill.textContent = 'Insert';

        li.append(num, code, pill);

        li.addEventListener('mouseenter', () => {
          this.setActiveIndex(idx, false);
        });

        li.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.setActiveIndex(idx, false);
          if (typeof this.onSelect === 'function') {
            this.onSelect(this.suggestions[idx]);
          }
        });

        this.listEl.appendChild(li);
      });
    }

    updateDetail() {
      const current = this.getSelectedSuggestion();
      if (!current) return;

      this.headerTitleEl.textContent = current.title || current.trigger;
      this.catBadgeEl.textContent = (current.categoryMeta && current.categoryMeta.shortLabel) || 'C++';
      this.countEl.textContent = `${this.activeIndex + 1}/${this.suggestions.length}`;
      this.detailLabelEl.textContent = current.label || current.title;
      this.detailDescEl.textContent = current.description || '';
    }

    renderFooter(settings) {
      this.footerKeysEl.textContent = '';
      const acceptText = settings.acceptKey === 'enter'
        ? 'Enter'
        : (settings.acceptKey === 'tab' ? 'Tab' : 'Enter/Tab');

      const hints = [
        ['↑↓', 'Navigate'],
        [acceptText, 'Insert'],
        ['Esc', 'Close']
      ];

      for (const [key, action] of hints) {
        const wrap = document.createElement('span');
        const kbd = document.createElement('span');
        kbd.className = 'sm-kbd';
        kbd.textContent = key;
        wrap.append(kbd, document.createTextNode(action));
        this.footerKeysEl.appendChild(wrap);
      }
    }

    setActiveIndex(nextIndex, shouldScroll = true) {
      if (!this.suggestions.length) return;
      const len = this.suggestions.length;
      this.activeIndex = ((nextIndex % len) + len) % len;

      const items = this.listEl.children;
      for (let i = 0; i < items.length; i++) {
        const isActive = i === this.activeIndex;
        items[i].classList.toggle('sm-active', isActive);
        items[i].setAttribute('aria-selected', isActive ? 'true' : 'false');
      }

      if (shouldScroll && items[this.activeIndex]) {
        items[this.activeIndex].scrollIntoView({ block: 'nearest' });
      }
      this.updateDetail();
    }

    moveSelection(delta) {
      this.setActiveIndex(this.activeIndex + delta, true);
    }

    position(rect, settings = {}) {
      if (!this.root) return;

      const margin = 12;
      const offsetY = typeof settings.popupOffsetY === 'number' ? settings.popupOffsetY : 6;
      const mode = settings.popupPosition || 'cursor';

      // Measure current popup dimensions
      const popupRect = this.root.getBoundingClientRect();
      const popupW = popupRect.width || 440;
      const popupH = popupRect.height || 300;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let left = margin;
      let top = margin;

      if (mode === 'top-right' && rect && rect.editorRect) {
        left = Math.max(margin, rect.editorRect.right - popupW - margin);
        top = Math.max(margin, rect.editorRect.top + margin);
      } else if (mode === 'bottom-right' && rect && rect.editorRect) {
        left = Math.max(margin, rect.editorRect.right - popupW - margin);
        top = Math.max(margin, rect.editorRect.bottom - popupH - margin);
      } else if (rect) {
        left = rect.left;
        top = rect.bottom + offsetY;

        if (top + popupH > vh - margin) {
          const aboveTop = rect.top - popupH - offsetY;
          if (aboveTop >= margin) {
            top = aboveTop;
          } else {
            top = Math.max(margin, vh - popupH - margin);
          }
        }
      } else {
        left = Math.max(margin, vw - popupW - 24);
        top = 80;
      }

      left = Math.max(margin, Math.min(left, vw - popupW - margin));
      top = Math.max(margin, Math.min(top, vh - popupH - margin));

      this.root.style.left = `${Math.round(left)}px`;
      this.root.style.top = `${Math.round(top)}px`;
    }

    hide() {
      if (!this.visible) return;
      this.visible = false;
      this.suggestions = [];
      if (this.root) {
        this.root.classList.remove('sm-visible');
      }
    }
  }

  window.SyntaxMatePopupUI = AutocompletePopupUI;
})();
