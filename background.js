(() => {
  'use strict';

  const DEFAULT_SETTINGS = {
    enabled: true,
    language: 'cpp',
    soundEnabled: false,
    popupPosition: 'cursor', // 'cursor' | 'top-right' | 'bottom-right'
    popupOffsetY: 6,
    acceptKey: 'both', // 'both' | 'enter' | 'tab'
    minTriggerLength: 2,
    maxSuggestions: 8,
    categories: {
      stl_containers: true,
      associative_containers: true,
      stl_algorithms: true,
      cpp_structures: true,
      dsa_operations: true
    }
  };

  function getStorageArea() {
    return chrome.storage && chrome.storage.sync ? chrome.storage.sync : chrome.storage.local;
  }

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

  async function ensureDefaults() {
    const area = getStorageArea();
    return new Promise((resolve) => {
      area.get(['syntaxmateSettings'], (result) => {
        const merged = mergeSettings(result && result.syntaxmateSettings);
        area.set({ syntaxmateSettings: merged }, () => resolve(merged));
      });
    });
  }

  chrome.runtime.onInstalled.addListener(() => {
    ensureDefaults();
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') {
      return false;
    }

    if (message.type === 'GET_DEFAULT_SETTINGS') {
      sendResponse({ settings: DEFAULT_SETTINGS });
      return false;
    }

    if (message.type === 'GET_SETTINGS') {
      const area = getStorageArea();
      area.get(['syntaxmateSettings'], (result) => {
        sendResponse({ settings: mergeSettings(result && result.syntaxmateSettings) });
      });
      return true;
    }

    if (message.type === 'RESET_SETTINGS') {
      const area = getStorageArea();
      area.set({ syntaxmateSettings: DEFAULT_SETTINGS }, () => {
        sendResponse({ settings: DEFAULT_SETTINGS });
      });
      return true;
    }

    return false;
  });
})();
