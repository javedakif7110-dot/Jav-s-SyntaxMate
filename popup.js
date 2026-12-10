(() => {
  'use strict';

  const DEFAULT_SETTINGS = {
    enabled: true,
    language: 'cpp',
    soundEnabled: false,
    popupPosition: 'cursor',
    popupOffsetY: 6,
    acceptKey: 'both',
    minTriggerLength: 2,
    maxSuggestions: 10,
    categories: {
      stl_containers: true,
      associative_containers: true,
      stl_algorithms: true,
      cpp_structures: true,
      dsa_operations: true
    }
  };

  let settings = { ...DEFAULT_SETTINGS };
  const engine = new window.SyntaxMateEngine(window.SyntaxMateMatcher);

  function mergeSettings(stored) {
    const base = stored && typeof stored === 'object' ? stored : {};
    return {
      ...DEFAULT_SETTINGS,
      ...base,
      categories: {
        ...DEFAULT_SETTINGS.categories,
        ...(base.categories && typeof base.categories === 'object' ? base.categories : {})
      }
    };
  }

  function getStorageArea() {
    return chrome.storage && chrome.storage.sync ? chrome.storage.sync : chrome.storage.local;
  }

  function loadSettings() {
    return new Promise((resolve) => {
      if (!chrome.storage) {
        resolve(settings);
        return;
      }
      getStorageArea().get(['syntaxmateSettings'], (res) => {
        settings = mergeSettings(res && res.syntaxmateSettings);
        resolve(settings);
      });
    });
  }

  function saveSettings(next) {
    settings = mergeSettings(next);
    return new Promise((resolve) => {
      if (!chrome.storage) {
        showSaveToast();
        resolve(settings);
        return;
      }
      getStorageArea().set({ syntaxmateSettings: settings }, () => {
        showSaveToast();
        resolve(settings);
      });
    });
  }

  let toastTimer = null;
  function showSaveToast() {
    const toast = document.getElementById('saveToast');
    if (!toast) return;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1400);
  }

  function initTabs() {
    const tabs = document.querySelectorAll('.tab');
    const panels = document.querySelectorAll('.panel');

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        tabs.forEach((t) => t.classList.toggle('active', t === tab));
        panels.forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
      });
    });
  }

  function syncSettingsUI() {
    document.getElementById('globalToggle').checked = settings.enabled;
    document.getElementById('settingEnabled').checked = settings.enabled;
    document.getElementById('settingSound').checked = Boolean(settings.soundEnabled);
    document.getElementById('settingPosition').value = settings.popupPosition || 'cursor';
    document.getElementById('settingAcceptKey').value = settings.acceptKey || 'both';
    document.getElementById('settingMinLen').value = String(settings.minTriggerLength || 2);

    const hintEl = document.getElementById('acceptKeyHint');
    if (hintEl) {
      if (settings.acceptKey === 'enter') hintEl.innerHTML = '<kbd>Enter</kbd>';
      else if (settings.acceptKey === 'tab') hintEl.innerHTML = '<kbd>Tab</kbd>';
      else hintEl.innerHTML = '<kbd>Enter</kbd> / <kbd>Tab</kbd>';
    }

    const db = engine.getDatabase('cpp');
    const catWrap = document.getElementById('categoryToggles');
    if (db && catWrap) {
      catWrap.textContent = '';
      for (const cat of db.categories) {
        const row = document.createElement('div');
        row.className = 'setting-row';

        const info = document.createElement('div');
        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = cat.label;
        const desc = document.createElement('div');
        desc.className = 'setting-desc';
        desc.textContent = cat.description;
        info.append(title, desc);

        const label = document.createElement('label');
        label.className = 'switch small';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = settings.categories[cat.id] !== false;
        input.addEventListener('change', () => {
          const nextCats = { ...settings.categories, [cat.id]: input.checked };
          saveSettings({ ...settings, categories: nextCats });
        });
        const slider = document.createElement('span');
        slider.className = 'slider';
        label.append(input, slider);

        row.append(info, label);
        catWrap.appendChild(row);
      }
    }
  }

  function bindSettingsEvents() {
    const globalToggle = document.getElementById('globalToggle');
    const settingEnabled = document.getElementById('settingEnabled');

    const toggleEnabled = (val) => {
      globalToggle.checked = val;
      settingEnabled.checked = val;
      saveSettings({ ...settings, enabled: val });
      refreshActiveTabStatus();
    };

    globalToggle.addEventListener('change', () => toggleEnabled(globalToggle.checked));
    settingEnabled.addEventListener('change', () => toggleEnabled(settingEnabled.checked));

    document.getElementById('settingSound').addEventListener('change', (e) => {
      saveSettings({ ...settings, soundEnabled: e.target.checked });
    });

    document.getElementById('settingPosition').addEventListener('change', (e) => {
      saveSettings({ ...settings, popupPosition: e.target.value });
    });

    document.getElementById('settingAcceptKey').addEventListener('change', (e) => {
      saveSettings({ ...settings, acceptKey: e.target.value }).then(syncSettingsUI);
    });

    document.getElementById('settingMinLen').addEventListener('change', (e) => {
      saveSettings({ ...settings, minTriggerLength: parseInt(e.target.value, 10) || 2 });
    });

    document.getElementById('resetSettingsBtn').addEventListener('click', () => {
      saveSettings(DEFAULT_SETTINGS).then(() => {
        syncSettingsUI();
        refreshActiveTabStatus();
      });
    });
  }

  function populateLibraryFilters() {
    const db = engine.getDatabase('cpp');
    const select = document.getElementById('libraryCategory');
    if (!db || !select) return;
    for (const cat of db.categories) {
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = cat.label;
      select.appendChild(opt);
    }
  }

  function renderLibrary() {
    const query = document.getElementById('librarySearch').value;
    const category = document.getElementById('libraryCategory').value;
    const results = engine.searchLibrary(query, category, 'cpp');

    const statsEl = document.getElementById('libraryStats');
    const totalVars = results.reduce((sum, e) => sum + (e.variations ? e.variations.length : 0), 0);
    statsEl.textContent = `Showing ${results.length} topics (${totalVars} syntax variations)`;

    const container = document.getElementById('libraryResults');
    container.textContent = '';

    if (!results.length) {
      const empty = document.createElement('div');
      empty.className = 'card';
      empty.textContent = 'No matching C++ syntax templates found.';
      container.appendChild(empty);
      return;
    }

    for (const entry of results) {
      const card = document.createElement('div');
      card.className = 'lib-entry';

      const head = document.createElement('div');
      head.className = 'lib-entry-head';

      const title = document.createElement('span');
      title.className = 'lib-entry-title';
      title.textContent = entry.title;

      const trig = document.createElement('span');
      trig.className = 'lib-trigger';
      trig.textContent = entry.trigger;

      head.append(title, trig);

      const desc = document.createElement('div');
      desc.className = 'lib-desc';
      desc.textContent = entry.description;

      const varsWrap = document.createElement('div');
      varsWrap.className = 'lib-vars';

      const maxShown = query.trim() ? entry.variations.length : Math.min(4, entry.variations.length);
      for (let i = 0; i < maxShown; i++) {
        const v = entry.variations[i];
        const row = document.createElement('div');
        row.className = 'lib-var-row';

        const codeEl = document.createElement('code');
        codeEl.className = 'lib-var-code';
        codeEl.textContent = v.code.replace(/\s*\n\s*/g, ' ');
        codeEl.title = v.code;

        const copyBtn = document.createElement('button');
        copyBtn.className = 'copy-btn';
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(v.code);
            copyBtn.textContent = 'Copied!';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1000);
          } catch (_e) {
            copyBtn.textContent = 'Copy';
          }
        });

        row.append(codeEl, copyBtn);
        varsWrap.appendChild(row);
      }

      card.append(head, desc, varsWrap);
      container.appendChild(card);
    }
  }

  function refreshActiveTabStatus() {
    const badge = document.getElementById('statusBadge');
    const msg = document.getElementById('statusMessage');

    if (!settings.enabled) {
      badge.className = 'badge badge-warn';
      badge.textContent = 'Disabled';
      msg.textContent = "Jav's SyntaxMate is currently disabled. Toggle the switch above to re-enable autocomplete.";
      return;
    }

    if (!chrome.tabs || !chrome.tabs.query) {
      badge.className = 'badge badge-neutral';
      badge.textContent = 'Standalone';
      msg.textContent = 'Open LeetCode, HackerRank, GeeksforGeeks, or Codeforces in Chrome to activate.';
      return;
    }

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const activeTab = tabs && tabs[0];
      if (!activeTab || !activeTab.id) {
        badge.className = 'badge badge-neutral';
        badge.textContent = 'No Tab';
        msg.textContent = 'No active tab detected.';
        return;
      }

      const url = activeTab.url || '';
      const supportedMatch = /leetcode\.(com|cn)|hackerrank\.com|geeksforgeeks\.org|codeforces\.com/i.test(url);

      if (!supportedMatch) {
        badge.className = 'badge badge-neutral';
        badge.textContent = 'Standby';
        msg.textContent = 'Navigate to LeetCode, HackerRank, GeeksforGeeks, or Codeforces and open a C++ problem editor.';
        return;
      }

      chrome.tabs.sendMessage(activeTab.id, { type: 'GET_TAB_STATUS' }, (resp) => {
        if (chrome.runtime.lastError || !resp || !resp.status) {
          badge.className = 'badge badge-warn';
          badge.textContent = 'Reload Tab';
          msg.textContent = "Supported platform detected. Refresh the coding page if you just installed or updated Jav's SyntaxMate.";
          return;
        }

        const st = resp.status;
        document.querySelectorAll('.platform-pill').forEach((pill) => {
          pill.classList.toggle('is-current', pill.dataset.platform === st.platformId);
        });

        if (st.ready) {
          badge.className = 'badge badge-ok';
          badge.textContent = 'Active';
        } else {
          badge.className = 'badge badge-warn';
          badge.textContent = st.isCpp ? 'Waiting' : 'Paused';
        }
        msg.textContent = st.message;
      });
    });
  }

  async function init() {
    initTabs();
    await Promise.all([loadSettings(), engine.loadDatabase('cpp')]);

    const stats = engine.getStats('cpp');
    document.getElementById('templateCount').textContent = `${stats.entryCount} topics (${stats.variationCount})`;

    syncSettingsUI();
    bindSettingsEvents();
    populateLibraryFilters();
    renderLibrary();

    document.getElementById('librarySearch').addEventListener('input', renderLibrary);
    document.getElementById('libraryCategory').addEventListener('change', renderLibrary);

    refreshActiveTabStatus();
  }

  document.addEventListener('DOMContentLoaded', () => {
    init().catch((err) => {
      console.error("[Jav's SyntaxMate Popup]", err);
    });
  });
})();
