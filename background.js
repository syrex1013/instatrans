/**
 * Instagram DM Translator - Background Service Worker
 * Features:
 * - Persistent translation cache across page refreshes (0ms restore)
 * - Atomic real-time statistics accounting
 * - CORS-free background translation fetches with fallback
 * - Auto-update checking & GA4 analytics
 */

try {
  importScripts('analytics.js', 'translator.js');
} catch (e) {
  console.error('[Instagram Translator Background] Failed to importScripts:', e);
}

const DEFAULT_SETTINGS = {
  provider: 'free',
  deeplApiKey: '',
  enabled: true,
  autoTranslateIncoming: true,
  autoTranslateOutgoing: true,
  autoUpdateEnabled: true
};

const DEFAULT_STATS = {
  totalWords: 0,
  totalChars: 0,
  totalMessages: 0,
  incomingCount: 0,
  outgoingCount: 0,
  firstUsed: Date.now(),
  lastUsed: Date.now()
};

// In-memory quick lookup cache
const quickCache = new Map();

/**
 * Handle extension install / update lifecycle and track GA4 install events.
 */
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log(`[Instagram Translator Background] Lifecycle event: ${details.reason}`);

  try {
    const manifest = chrome.runtime.getManifest();
    const existing = await chrome.storage.local.get([...Object.keys(DEFAULT_SETTINGS), 'stats', 'updateInfo', 'persistentCache']);
    const toSet = {};
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (existing[key] === undefined) {
        toSet[key] = DEFAULT_SETTINGS[key];
      }
    }
    if (existing.stats === undefined) {
      toSet.stats = { ...DEFAULT_STATS, firstUsed: Date.now() };
    }
    if (existing.persistentCache === undefined) {
      toSet.persistentCache = {};
    }
    if (existing.updateInfo === undefined) {
      toSet.updateInfo = {
        lastChecked: Date.now(),
        updateAvailable: false,
        latestVersion: manifest.version,
        currentVersion: manifest.version
      };
    }
    if (Object.keys(toSet).length > 0) {
      await chrome.storage.local.set(toSet);
    }
    // Set periodic update check alarm (every 6 hours)
    if (chrome.alarms && chrome.alarms.create) {
      chrome.alarms.create('checkExtensionUpdatesAlarm', {
        periodInMinutes: 360
      });
    }

    // Initial update check on install/update
    checkForUpdates();

    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      if (details.reason === 'install') {
        Analytics.trackEvent('extension_install', { version: manifest.version });
      } else if (details.reason === 'update') {
        Analytics.trackEvent('extension_update', { previous_version: details.previousVersion || 'unknown', new_version: manifest.version });
      }
    }
  } catch (error) {
    console.error('[Instagram Translator Background] Error initializing storage defaults:', error);
  }
});

/**
 * Checks for extension updates via GitHub releases API (since not in Chrome Web Store).
 */
async function checkForUpdates() {
  const manifest = chrome.runtime.getManifest();
  const currentVersion = manifest.version;
  let updateAvailable = false;
  let latestVersion = currentVersion;
  let downloadUrl = '';

  try {
    // Check GitHub releases for latest version
    const response = await fetch('https://api.github.com/repos/syrex1013/instatrans/releases/latest');
    if (response.ok) {
      const release = await response.json();
      if (release && release.tag_name && release.html_url) {
        const latestTag = release.tag_name.replace(/^v/, '');
        latestVersion = latestTag;
        
        // Simple version comparison (assumes semantic versioning)
        const currentParts = currentVersion.split('.').map(Number);
        const latestParts = latestVersion.split('.').map(Number);
        
        for (let i = 0; i < 3; i++) {
          if (latestParts[i] > currentParts[i]) {
            updateAvailable = true;
            downloadUrl = release.html_url;
            break;
          } else if (latestParts[i] < currentParts[i]) {
            break;
          }
        }
      }
    }
  } catch (e) {
    console.warn('[Instagram Translator] GitHub update check failed:', e);
  }

  const updateInfo = {
    lastChecked: Date.now(),
    updateAvailable,
    currentVersion,
    latestVersion,
    downloadUrl
  };

  await chrome.storage.local.set({ updateInfo });

  if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
    Analytics.trackEvent('check_for_updates', {
      update_available: updateAvailable,
      current_version: currentVersion,
      latest_version: latestVersion
    });
  }

  return updateInfo;
}

if (chrome.alarms && chrome.alarms.onAlarm) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'checkExtensionUpdatesAlarm') {
      checkForUpdates();
    }
  });
}

/**
 * Helper to record statistics atomically in chrome.storage.local.
 */
async function recordStats(text, isOutgoing = false) {
  if (!text || typeof text !== 'string') return;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const chars = text.trim().length;

  try {
    const res = await chrome.storage.local.get(['stats']);
    const currentStats = res.stats || { ...DEFAULT_STATS, firstUsed: Date.now() };

    currentStats.totalWords = (currentStats.totalWords || 0) + words;
    currentStats.totalChars = (currentStats.totalChars || 0) + chars;
    currentStats.totalMessages = (currentStats.totalMessages || 0) + 1;
    if (isOutgoing) {
      currentStats.outgoingCount = (currentStats.outgoingCount || 0) + 1;
    } else {
      currentStats.incomingCount = (currentStats.incomingCount || 0) + 1;
    }
    currentStats.lastUsed = Date.now();

    await chrome.storage.local.set({ stats: currentStats });
  } catch (e) {
    console.warn('[Instagram Translator Background] Failed to record stats:', e);
  }
}

/**
 * Persistent Translation Cache helpers.
 */
async function getPersistentTranslation(cacheKey) {
  if (quickCache.has(cacheKey)) {
    return quickCache.get(cacheKey);
  }
  try {
    const res = await chrome.storage.local.get(['persistentCache']);
    if (res.persistentCache && res.persistentCache[cacheKey]) {
      quickCache.set(cacheKey, res.persistentCache[cacheKey]);
      return res.persistentCache[cacheKey];
    }
  } catch (e) {
    // Ignore storage read error
  }
  return null;
}

async function setPersistentTranslation(cacheKey, text) {
  quickCache.set(cacheKey, text);
  try {
    const res = await chrome.storage.local.get(['persistentCache']);
    const persistentCache = res.persistentCache || {};
    
    // Bound cache size to 1000 items
    const keys = Object.keys(persistentCache);
    if (keys.length > 1000) {
      for (let i = 0; i < 200; i++) {
        delete persistentCache[keys[i]];
      }
    }
    
    persistentCache[cacheKey] = text;
    await chrome.storage.local.set({ persistentCache });
  } catch (e) {
    // Ignore storage write error
  }
}

/**
 * Listen for messages from content scripts, options page, and popup.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;

  switch (message.type) {
    case 'GET_SETTINGS': {
      chrome.storage.local.get([...Object.keys(DEFAULT_SETTINGS), 'stats', 'updateInfo']).then((res) => {
        sendResponse({
          provider: res.provider || 'free',
          deeplApiKey: res.deeplApiKey || '',
          enabled: res.enabled !== undefined ? res.enabled : true,
          autoTranslateIncoming: res.autoTranslateIncoming !== undefined ? res.autoTranslateIncoming : true,
          autoTranslateOutgoing: res.autoTranslateOutgoing !== undefined ? res.autoTranslateOutgoing : true,
          stats: res.stats || { ...DEFAULT_STATS },
          updateInfo: res.updateInfo || {
            lastChecked: Date.now(),
            updateAvailable: false,
            currentVersion: chrome.runtime.getManifest().version,
            latestVersion: chrome.runtime.getManifest().version
          }
        });
      }).catch((err) => {
        sendResponse({ error: err.message, ...DEFAULT_SETTINGS, stats: DEFAULT_STATS });
      });
      return true;
    }

    case 'SAVE_SETTINGS': {
      const { settings } = message;
      if (!settings || typeof settings !== 'object') {
        sendResponse({ success: false, error: 'Invalid settings payload' });
        return;
      }
      chrome.storage.local.set(settings).then(() => {
        if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
          Analytics.trackEvent('save_settings', {
            provider: settings.provider,
            enabled: settings.enabled
          });
        }
        sendResponse({ success: true });
      }).catch((err) => {
        sendResponse({ success: false, error: err.message });
      });
      return true;
    }

    case 'CHECK_FOR_UPDATES': {
      checkForUpdates().then((updateInfo) => {
        sendResponse({ success: true, updateInfo });
      }).catch((err) => {
        sendResponse({ success: false, error: err.message });
      });
      return true;
    }

    case 'TRACK_EVENT': {
      const { eventName, params } = message;
      if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
        Analytics.trackEvent(eventName, params);
      }
      sendResponse({ success: true });
      return true;
    }

    case 'RECORD_STATS': {
      const { text, words = 0, chars = 0, isOutgoing = false } = message;
      if (text) {
        recordStats(text, isOutgoing).then(() => {
          sendResponse({ success: true });
        });
      } else {
        (async () => {
          try {
            const res = await chrome.storage.local.get(['stats']);
            const currentStats = res.stats || { ...DEFAULT_STATS, firstUsed: Date.now() };
            currentStats.totalWords = (currentStats.totalWords || 0) + words;
            currentStats.totalChars = (currentStats.totalChars || 0) + chars;
            currentStats.totalMessages = (currentStats.totalMessages || 0) + 1;
            if (isOutgoing) {
              currentStats.outgoingCount = (currentStats.outgoingCount || 0) + 1;
            } else {
              currentStats.incomingCount = (currentStats.incomingCount || 0) + 1;
            }
            currentStats.lastUsed = Date.now();
            await chrome.storage.local.set({ stats: currentStats });
            sendResponse({ success: true, stats: currentStats });
          } catch (e) {
            sendResponse({ success: false, error: e.message });
          }
        })();
      }
      return true;
    }

    case 'RESET_STATS': {
      const freshStats = { ...DEFAULT_STATS, firstUsed: Date.now() };
      chrome.storage.local.set({ stats: freshStats }).then(() => {
        if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
          Analytics.trackEvent('stats_reset');
        }
        sendResponse({ success: true, stats: freshStats });
      }).catch((err) => {
        sendResponse({ success: false, error: err.message });
      });
      return true;
    }

    case 'TRANSLATE': {
      (async () => {
        const startTime = Date.now();
        try {
          const { text, sourceLang, targetLang, isOutgoing = false, skipStats = false } = message;
          let provider = message.provider;
          let apiKey = message.apiKey;

          const cleanText = text ? text.trim() : '';
          if (!cleanText) {
            sendResponse({ success: true, translatedText: '' });
            return;
          }

          const sl = sourceLang ? sourceLang.toUpperCase() : 'AUTO';
          const tl = targetLang ? targetLang.toUpperCase() : 'PL';
          const cacheKey = `${sl}->${tl}:${cleanText}`;

          // 1. Check persistent storage cache for instant 0ms restoration
          const cached = await getPersistentTranslation(cacheKey);
          if (cached) {
            sendResponse({
              success: true,
              translatedText: cached,
              fromCache: true
            });
            return;
          }

          if (!provider || !apiKey) {
            const stored = await chrome.storage.local.get(['provider', 'deeplApiKey']);
            provider = provider || stored.provider || 'free';
            apiKey = apiKey || stored.deeplApiKey || '';
          }

          const translator = (typeof Translator !== 'undefined') ? Translator : (self.Translator || globalThis.Translator);
          if (!translator || typeof translator.translate !== 'function') {
            sendResponse({
              success: false,
              translatedText: null,
              error: 'TRANSLATOR_UNAVAILABLE',
              message: 'Translator utility is unavailable in background.'
            });
            return;
          }

          // Execute translation in privileged background extension context
          const result = await translator.translate(cleanText, sourceLang, targetLang, apiKey, provider);
          const durationMs = Date.now() - startTime;
          
          if (result !== null && typeof result === 'string' && result.trim().length > 0) {
            // Save to persistent storage cache
            await setPersistentTranslation(cacheKey, result.trim());

            if (!skipStats) {
              await recordStats(cleanText, isOutgoing);
            }

            if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
              const words = cleanText.split(/\s+/).filter(Boolean).length;
              Analytics.trackEvent(isOutgoing ? 'translate_outgoing' : 'translate_incoming', {
                words: words,
                chars: cleanText.length,
                provider: provider,
                source_lang: sourceLang || 'auto',
                target_lang: targetLang,
                duration_ms: durationMs
              });
            }

            sendResponse({
              success: true,
              translatedText: result.trim()
            });
          } else {
            if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
              Analytics.trackEvent('translation_error', {
                error_type: 'EMPTY_OR_FAILED',
                provider: provider,
                duration_ms: durationMs
              });
            }

            sendResponse({
              success: false,
              translatedText: null,
              error: 'TRANSLATION_FAILED',
              message: 'Translation returned no result.'
            });
          }
        } catch (err) {
          if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
            Analytics.trackEvent('translation_error', {
              error_type: 'EXCEPTION',
              message: err.message
            });
          }

          sendResponse({
            success: false,
            translatedText: null,
            error: 'EXCEPTION',
            message: err.message
          });
        }
      })();
      return true;
    }
    case 'CHECK_UPDATES': {
      (async () => {
        try {
          const updateInfo = await checkForUpdates();
          sendResponse({ success: true, updateInfo });
        } catch (err) {
          sendResponse({ success: false, error: err.message });
        }
      })();
      return true;
    }

    case 'OPEN_OPTIONS': {
      if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
        Analytics.trackEvent('open_options_page');
      }
      chrome.runtime.openOptionsPage();
      sendResponse({ success: true });
      return true;
    }

    default:
      break;
  }
});
