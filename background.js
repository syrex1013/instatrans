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
  grammarFixEnabled: true,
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
 * Semantic version compare: 1 if a>b, -1 if a<b, 0 if equal.
 */
function compareVersions(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

/**
 * Pick best GitHub release asset for auto-download/auto-install.
 * Prefer signed .crx (Chrome can install/update), fallback to .zip.
 */
function pickReleaseAsset(release) {
  const assets = Array.isArray(release && release.assets) ? release.assets : [];
  const crx = assets.find((a) => /\.crx$/i.test(a.name || '') && a.browser_download_url);
  if (crx) {
    return {
      downloadUrl: crx.browser_download_url,
      assetName: crx.name,
      assetType: 'crx',
      releaseUrl: release.html_url || ''
    };
  }
  const zip = assets.find((a) => /\.zip$/i.test(a.name || '') && a.browser_download_url);
  if (zip) {
    return {
      downloadUrl: zip.browser_download_url,
      assetName: zip.name,
      assetType: 'zip',
      releaseUrl: release.html_url || ''
    };
  }
  return {
    downloadUrl: release && release.html_url ? release.html_url : '',
    assetName: '',
    assetType: 'page',
    releaseUrl: release && release.html_url ? release.html_url : ''
  };
}

/**
 * Auto-download update package from GitHub Releases.
 */
async function downloadUpdatePackage(updateInfo, { force = false } = {}) {
  if (!updateInfo || !updateInfo.downloadUrl || updateInfo.assetType === 'page') {
    return { success: false, error: 'NO_DOWNLOAD_URL' };
  }

  const existing = await chrome.storage.local.get(['updateDownload']);
  if (!force && existing.updateDownload && existing.updateDownload.version === updateInfo.latestVersion && existing.updateDownload.state === 'complete') {
    return { success: true, alreadyDownloaded: true, downloadId: existing.updateDownload.downloadId };
  }

  if (!chrome.downloads || !chrome.downloads.download) {
    return { success: false, error: 'DOWNLOADS_API_UNAVAILABLE' };
  }

  const filename = updateInfo.assetName || `instagram-dm-translator-v${updateInfo.latestVersion}.${updateInfo.assetType || 'zip'}`;

  const downloadId = await chrome.downloads.download({
    url: updateInfo.downloadUrl,
    filename: `InstaTrans/${filename}`,
    conflictAction: 'overwrite',
    saveAs: false
  });

  const updateDownload = {
    downloadId,
    version: updateInfo.latestVersion,
    assetType: updateInfo.assetType,
    filename,
    state: 'in_progress',
    startedAt: Date.now()
  };
  await chrome.storage.local.set({ updateDownload });

  if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
    Analytics.trackEvent('update_download_started', {
      version: updateInfo.latestVersion,
      asset_type: updateInfo.assetType
    });
  }

  return { success: true, downloadId };
}

/**
 * Checks for extension updates via GitHub releases API and auto-downloads when available.
 * CRX installs also use Chrome's built-in update_url auto-install path.
 */
async function checkForUpdates({ autoDownload = true } = {}) {
  const manifest = chrome.runtime.getManifest();
  const currentVersion = manifest.version;
  let updateAvailable = false;
  let latestVersion = currentVersion;
  let downloadUrl = '';
  let assetName = '';
  let assetType = 'page';
  let releaseUrl = 'https://github.com/syrex1013/instatrans/releases/latest';

  try {
    const response = await fetch('https://api.github.com/repos/syrex1013/instatrans/releases/latest', {
      headers: { 'Accept': 'application/vnd.github+json' }
    });
    if (response.ok) {
      const release = await response.json();
      if (release && release.tag_name) {
        latestVersion = String(release.tag_name).replace(/^v/i, '');
        const asset = pickReleaseAsset(release);
        downloadUrl = asset.downloadUrl;
        assetName = asset.assetName;
        assetType = asset.assetType;
        releaseUrl = asset.releaseUrl || releaseUrl;
        updateAvailable = compareVersions(latestVersion, currentVersion) > 0;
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
    downloadUrl,
    assetName,
    assetType,
    releaseUrl
  };

  await chrome.storage.local.set({ updateInfo });

  if (updateAvailable && autoDownload && downloadUrl && assetType !== 'page') {
    try {
      await downloadUpdatePackage(updateInfo);
    } catch (e) {
      console.warn('[Instagram Translator] Auto-download failed:', e);
    }
  }

  // Also ask Chrome's built-in updater (works for CRX installs with update_url)
  try {
    if (chrome.runtime.requestUpdateCheck) {
      chrome.runtime.requestUpdateCheck(() => {});
    }
  } catch (e) {
    // ignore in unpacked mode
  }

  if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
    Analytics.trackEvent('check_for_updates', {
      update_available: updateAvailable,
      current_version: currentVersion,
      latest_version: latestVersion,
      asset_type: assetType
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

if (chrome.downloads && chrome.downloads.onChanged) {
  chrome.downloads.onChanged.addListener(async (delta) => {
    try {
      const stored = await chrome.storage.local.get(['updateDownload', 'updateInfo']);
      if (!stored.updateDownload || stored.updateDownload.downloadId !== delta.id) return;

      const patch = { ...stored.updateDownload };
      if (delta.state) {
        patch.state = delta.state.current;
      }
      if (delta.filename && delta.filename.current) {
        patch.filename = delta.filename.current;
      }
      if (delta.state && delta.state.current === 'complete') {
        patch.completedAt = Date.now();
        if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
          Analytics.trackEvent('update_download_complete', {
            version: patch.version,
            asset_type: patch.assetType
          });
        }
        // For CRX packages, open the file so Chrome can install/replace the extension.
        if (patch.assetType === 'crx' && chrome.downloads.open) {
          try { chrome.downloads.open(delta.id); } catch (e) {}
        }
        if (chrome.notifications && chrome.notifications.create) {
          chrome.notifications.create(`instatrans-update-${patch.version}`, {
            type: 'basic',
            iconUrl: 'icons/icon128.png',
            title: 'Instagram DM Translator update ready',
            message: patch.assetType === 'crx'
              ? `v${patch.version} downloaded. Confirm install in Chrome.`
              : `v${patch.version} ZIP downloaded. Extract over the extension folder, then click Reload.`
          });
        }
      }
      await chrome.storage.local.set({ updateDownload: patch });
    } catch (e) {
      console.warn('[Instagram Translator] download state sync failed:', e);
    }
  });
}

if (chrome.runtime && chrome.runtime.onUpdateAvailable) {
  chrome.runtime.onUpdateAvailable.addListener((details) => {
    console.log('[Instagram Translator] Chrome update available, reloading into', details && details.version);
    chrome.runtime.reload();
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
          let grammarFixEnabled = message.grammarFixEnabled;

          const cleanText = text ? text.trim() : '';
          if (!cleanText) {
            sendResponse({ success: true, translatedText: '' });
            return;
          }

          const sl = sourceLang ? sourceLang.toUpperCase() : 'AUTO';
          const tl = targetLang ? targetLang.toUpperCase() : 'PL';

          const stored = await chrome.storage.local.get(['provider', 'deeplApiKey', 'grammarFixEnabled']);
          provider = provider || stored.provider || 'free';
          apiKey = apiKey || stored.deeplApiKey || '';
          if (grammarFixEnabled === undefined) {
            grammarFixEnabled = stored.grammarFixEnabled !== undefined ? stored.grammarFixEnabled : true;
          }

          const cacheKey = `${sl}->${tl}:g${grammarFixEnabled ? 1 : 0}:${cleanText}`;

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

          // Translate, then optionally grammar-fix with free LanguageTool
          let result;
          if (typeof translator.translateAndFix === 'function') {
            result = await translator.translateAndFix(cleanText, sourceLang, targetLang, apiKey, provider, grammarFixEnabled);
          } else {
            result = await translator.translate(cleanText, sourceLang, targetLang, apiKey, provider);
            if (result && grammarFixEnabled && typeof translator.fixGrammar === 'function') {
              result = await translator.fixGrammar(result, targetLang || 'EN');
            }
          }
          const durationMs = Date.now() - startTime;

          if (result !== null && typeof result === 'string' && result.trim().length > 0) {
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
                grammar_fix: !!grammarFixEnabled,
                source_lang: sourceLang || 'auto',
                target_lang: targetLang,
                duration_ms: durationMs
              });
            }

            sendResponse({
              success: true,
              translatedText: result.trim(),
              grammarFixed: !!grammarFixEnabled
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
              error_type: err && err.name ? err.name : 'EXCEPTION',
              error_message: err && err.message ? err.message : String(err)
            });
          }
          sendResponse({
            success: false,
            translatedText: null,
            error: 'EXCEPTION',
            message: err && err.message ? err.message : String(err)
          });
        }
      })();
      return true;
    }

    case 'CHECK_UPDATES':
    case 'CHECK_FOR_UPDATES': {
      (async () => {
        try {
          const updateInfo = await checkForUpdates({ autoDownload: true });
          sendResponse({ success: true, updateInfo });
        } catch (err) {
          sendResponse({ success: false, error: err.message });
        }
      })();
      return true;
    }

    case 'DOWNLOAD_UPDATE':
    case 'APPLY_UPDATE': {
      (async () => {
        try {
          let updateInfo = (await chrome.storage.local.get(['updateInfo'])).updateInfo;
          if (!updateInfo || !updateInfo.updateAvailable) {
            updateInfo = await checkForUpdates({ autoDownload: false });
          }
          if (!updateInfo || !updateInfo.updateAvailable) {
            sendResponse({ success: true, upToDate: true, updateInfo });
            return;
          }

          const result = await downloadUpdatePackage(updateInfo, { force: true });

          // Prefer Chrome's native updater/install path when possible.
          try {
            if (chrome.runtime.requestUpdateCheck) {
              chrome.runtime.requestUpdateCheck((status) => {
                if (status === 'update_available') {
                  // onUpdateAvailable listener will reload/install
                }
              });
            }
          } catch (e) {}

          sendResponse({ success: true, updateInfo, download: result });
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
