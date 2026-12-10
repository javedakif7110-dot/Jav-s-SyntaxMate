(() => {
  'use strict';

  if (window.__syntaxMateContentInitialized) return;
  window.__syntaxMateContentInitialized = true;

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

  let currentSettings = { ...DEFAULT_SETTINGS };
  let activeAdapter = null;
  let syntaxEngine = null;
  let controller = null;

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

  function selectPlatformAdapter() {
    const adapters = window.SyntaxMateAdapters || [];
    const host = window.location.hostname;
    for (const adapter of adapters) {
      if (adapter.matchesHost(host)) {
        return adapter;
      }
    }
    return new window.SyntaxMateBaseAdapter('generic', host || 'Web Editor');
  }

  function loadSettings() {
    return new Promise((resolve) => {
      if (!chrome.storage) {
        resolve(currentSettings);
        return;
      }
      const area = chrome.storage.sync || chrome.storage.local;
      area.get(['syntaxmateSettings'], (result) => {
        currentSettings = mergeSettings(result && result.syntaxmateSettings);
        resolve(currentSettings);
      });
    });
  }

  async function init() {
    activeAdapter = selectPlatformAdapter();
    syntaxEngine = new window.SyntaxMateEngine(window.SyntaxMateMatcher);

    await Promise.all([
      loadSettings(),
      syntaxEngine.loadDatabase('cpp')
    ]);

    const popupUI = new window.SyntaxMatePopupUI({
      onSelect: (suggestion) => {
        if (controller) {
          controller.acceptSelection(suggestion);
        }
      }
    });

    controller = new window.SyntaxMateAutocompleteController({
      adapter: activeAdapter,
      syntaxEngine,
      popupUI,
      insertionEngine: window.SyntaxMateInsertion,
      getSettings: () => currentSettings
    });
    controller.start();

    if (chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes) => {
        if (changes.syntaxmateSettings && changes.syntaxmateSettings.newValue) {
          currentSettings = mergeSettings(changes.syntaxmateSettings.newValue);
          if (!currentSettings.enabled && controller) {
            controller.hidePopup();
          }
        }
      });
    }

    if (chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (!message || typeof message !== 'object') return false;
        if (message.type === 'GET_TAB_STATUS') {
          const status = activeAdapter ? activeAdapter.getCompatibilityStatus() : null;
          const stats = syntaxEngine ? syntaxEngine.getStats('cpp') : null;
          sendResponse({ status, stats });
          return false;
        }
        return false;
      });
    }
  }

  init().catch((err) => {
    console.warn("[Jav's SyntaxMate] Initialization warning:", err);
  });
})();
