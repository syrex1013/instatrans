/**
 * Instagram DM Translator - Extension Popup Controller
 * Manages live master toggle, directional settings, real-time translation statistics,
 * Instagram connection status, auto-update notifications, and Google Analytics.
 */

document.addEventListener('DOMContentLoaded', async () => {
  const masterToggle = document.getElementById('masterToggle');
  const incomingToggle = document.getElementById('incomingToggle');
  const outgoingToggle = document.getElementById('outgoingToggle');
  const grammarToggle = document.getElementById('grammarToggle');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const tabStatusText = document.getElementById('tabStatusText');

  const statMessages = document.getElementById('statMessages');
  const statMsgBreakdown = document.getElementById('statMsgBreakdown');
  const statWords = document.getElementById('statWords');
  const statChars = document.getElementById('statChars');
  const statTimeSaved = document.getElementById('statTimeSaved');

  const providerTag = document.getElementById('providerTag');
  const providerName = document.getElementById('providerName');
  const changeEngineLink = document.getElementById('changeEngineLink');
  const openOptionsBtn = document.getElementById('openOptionsBtn');
  const resetStatsBtn = document.getElementById('resetStatsBtn');
  const checkUpdateBtn = document.getElementById('checkUpdateBtn');
  const updateBanner = document.getElementById('updateBanner');
  const updateVersionText = document.getElementById('updateVersionText');
  const applyUpdateBtn = document.getElementById('applyUpdateBtn');

  // 1. Format Helpers
  function formatNumber(num) {
    if (num === undefined || num === null) return '0';
    return Number(num).toLocaleString();
  }

  function formatTimeSaved(totalWords = 0, totalMessages = 0) {
    const seconds = Math.round((totalWords / 4.2) + (totalMessages * 4));
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.round((seconds / 60) * 10) / 10;
    if (mins < 60) return `${mins}m`;
    const hours = Math.round((mins / 60) * 10) / 10;
    return `${hours}h`;
  }

  // 2. Render State & Stats
  function updateUI(settings) {
    const isEnabled = settings.enabled !== undefined ? settings.enabled : true;
    masterToggle.checked = isEnabled;

    if (isEnabled) {
      statusDot.className = 'status-dot';
      statusText.textContent = 'Active & Translating';
    } else {
      statusDot.className = 'status-dot inactive';
      statusText.textContent = 'Translation Paused';
    }

    incomingToggle.checked = settings.autoTranslateIncoming !== undefined ? settings.autoTranslateIncoming : true;
    outgoingToggle.checked = settings.autoTranslateOutgoing !== undefined ? settings.autoTranslateOutgoing : true;
    if (grammarToggle) {
      grammarToggle.checked = settings.grammarFixEnabled !== undefined ? settings.grammarFixEnabled : true;
    }

    // Stats
    const stats = settings.stats || {};
    const totalMsgs = stats.totalMessages || 0;
    const totalW = stats.totalWords || 0;
    const totalC = stats.totalChars || 0;
    const inMsgs = stats.incomingCount || 0;
    const outMsgs = stats.outgoingCount || 0;

    statMessages.textContent = formatNumber(totalMsgs);
    statMsgBreakdown.textContent = `${formatNumber(inMsgs)} in · ${formatNumber(outMsgs)} out`;
    statWords.textContent = formatNumber(totalW);
    statChars.textContent = formatNumber(totalC);
    statTimeSaved.textContent = formatTimeSaved(totalW, totalMsgs);

    // Provider Badge
    if (settings.provider === 'deepl' && settings.deeplApiKey) {
      providerTag.textContent = 'DEEPL';
      providerTag.style.background = '#833AB4';
      providerName.textContent = 'DeepL Translation API';
    } else {
      providerTag.textContent = 'FREE';
      providerTag.style.background = 'var(--primary)';
      providerName.textContent = 'Google Translate Engine';
    }

    // Update Notification Banner
    const updateInfo = settings.updateInfo || {};
    if (updateInfo.updateAvailable && updateInfo.latestVersion) {
      updateBanner.classList.add('visible');
      updateVersionText.textContent = `v${updateInfo.latestVersion}`;
    } else {
      updateBanner.classList.remove('visible');
    }
  }

  // 3. Load from Storage & Track Page View
  try {
    const stored = await chrome.storage.local.get([
      'enabled',
      'autoTranslateIncoming',
      'autoTranslateOutgoing',
      'grammarFixEnabled',
      'provider',
      'deeplApiKey',
      'stats',
      'updateInfo'
    ]);
    updateUI(stored);

    if (typeof Analytics !== 'undefined' && Analytics.trackPageView) {
      Analytics.trackPageView('Extension Popup', '/popup.html');
    }
  } catch (err) {
    console.warn('[Instagram Translator Popup] Error loading settings:', err);
  }

  // 4. Check Current Tab URL for Instagram Connection Status
  try {
    if (chrome.tabs && chrome.tabs.query) {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs.length > 0 && tabs[0].url) {
        const url = tabs[0].url;
        if (url.includes('instagram.com/direct/t/')) {
          tabStatusText.textContent = '🟢 Connected to active Instagram DM';
          tabStatusText.style.color = '#10B981';
        } else if (url.includes('instagram.com/direct/')) {
          tabStatusText.textContent = '🟡 Instagram Direct Inbox open';
          tabStatusText.style.color = '#F59E0B';
        } else if (url.includes('instagram.com')) {
          tabStatusText.textContent = '⚪ Navigate to Direct Messages';
          tabStatusText.style.color = 'var(--text-secondary)';
        } else {
          tabStatusText.textContent = '⚪ Ready for Instagram Direct';
          tabStatusText.style.color = 'var(--text-secondary)';
        }
      }
    }
  } catch (e) {
    // Ignore tab query restriction
  }

  // 5. Interactive Event Listeners
  masterToggle.addEventListener('change', async () => {
    const enabled = masterToggle.checked;
    await chrome.storage.local.set({ enabled });
    if (enabled) {
      statusDot.className = 'status-dot';
      statusText.textContent = 'Active & Translating';
    } else {
      statusDot.className = 'status-dot inactive';
      statusText.textContent = 'Translation Paused';
    }

    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      Analytics.trackEvent('master_toggle', { enabled });
    }
  });

  incomingToggle.addEventListener('change', async () => {
    const enabled = incomingToggle.checked;
    await chrome.storage.local.set({ autoTranslateIncoming: enabled });
    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      Analytics.trackEvent('incoming_toggle', { enabled });
    }
  });

  outgoingToggle.addEventListener('change', async () => {
    const enabled = outgoingToggle.checked;
    await chrome.storage.local.set({ autoTranslateOutgoing: enabled });
    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      Analytics.trackEvent('outgoing_toggle', { enabled });
    }
  });

  if (grammarToggle) {
    grammarToggle.addEventListener('change', async () => {
      const enabled = grammarToggle.checked;
      await chrome.storage.local.set({ grammarFixEnabled: enabled });
      if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
        Analytics.trackEvent('grammar_fix_toggle', { enabled });
      }
    });
  }

  // Show banner if update already known
  try {
    const stored = await chrome.storage.local.get(['updateInfo', 'updateDownload']);
    if (stored.updateInfo && stored.updateInfo.updateAvailable) {
      updateBanner.classList.add('visible');
      updateVersionText.textContent = `v${stored.updateInfo.latestVersion}`;
      if (stored.updateDownload && stored.updateDownload.state === 'complete') {
        applyUpdateBtn.textContent = 'Install';
      }
    }
  } catch (e) {}

  // Check for updates (also triggers auto-download)
  checkUpdateBtn.addEventListener('click', async () => {
    checkUpdateBtn.disabled = true;
    checkUpdateBtn.style.opacity = '0.5';

    try {
      const response = await chrome.runtime.sendMessage({ type: 'CHECK_UPDATES' });
      if (response && response.updateInfo) {
        if (response.updateInfo.updateAvailable) {
          updateBanner.classList.add('visible');
          updateVersionText.textContent = `v${response.updateInfo.latestVersion}`;
          applyUpdateBtn.textContent = 'Install';
          alert(`Update v${response.updateInfo.latestVersion} found and download started.`);
        } else {
          alert(`You are using the latest version (v${response.updateInfo.currentVersion}).`);
        }
      }
    } catch (e) {
      console.warn('Update check error:', e);
    } finally {
      checkUpdateBtn.disabled = false;
      checkUpdateBtn.style.opacity = '1';
    }
  });

  // Apply/install update: auto-download from GitHub and open package for install
  applyUpdateBtn.addEventListener('click', async () => {
    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      Analytics.trackEvent('apply_update_clicked');
    }
    applyUpdateBtn.disabled = true;
    applyUpdateBtn.textContent = 'Downloading…';
    try {
      const response = await chrome.runtime.sendMessage({ type: 'APPLY_UPDATE' });
      if (response && response.upToDate) {
        alert('You are already on the latest version.');
        updateBanner.classList.remove('visible');
        return;
      }
      if (response && response.success) {
        const assetType = response.updateInfo && response.updateInfo.assetType;
        if (assetType === 'crx') {
          applyUpdateBtn.textContent = 'Installing…';
          alert('Update package downloaded. Confirm the Chrome install prompt (or open the .crx from Downloads/InstaTrans).');
        } else {
          applyUpdateBtn.textContent = 'Reload';
          alert('ZIP downloaded to Downloads/InstaTrans. Extract over your extension folder, then click Reload on chrome://extensions.');
          chrome.tabs.create({ url: 'chrome://extensions' });
        }
      } else {
        alert('Update download failed. Opening GitHub releases…');
        chrome.tabs.create({ url: 'https://github.com/syrex1013/instatrans/releases/latest' });
      }
    } catch (e) {
      console.warn('Apply update error:', e);
      chrome.tabs.create({ url: 'https://github.com/syrex1013/instatrans/releases/latest' });
    } finally {
      applyUpdateBtn.disabled = false;
      applyUpdateBtn.textContent = 'Install';
    }
  });

  // Open Options Page
  function openOptions() {
    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      Analytics.trackEvent('open_options_clicked');
    }
    if (chrome.runtime && chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open('options.html');
    }
  }

  openOptionsBtn.addEventListener('click', openOptions);
  changeEngineLink.addEventListener('click', (e) => {
    e.preventDefault();
    openOptions();
  });

  // Reset Stats
  resetStatsBtn.addEventListener('click', async () => {
    const confirmed = confirm('Reset all translation statistics to 0?');
    if (confirmed) {
      try {
        await chrome.runtime.sendMessage({ type: 'RESET_STATS' });
        statMessages.textContent = '0';
        statMsgBreakdown.textContent = '0 in · 0 out';
        statWords.textContent = '0';
        statChars.textContent = '0';
        statTimeSaved.textContent = '0s';
      } catch (e) {
        await chrome.storage.local.set({
          stats: {
            totalWords: 0,
            totalChars: 0,
            totalMessages: 0,
            incomingCount: 0,
            outgoingCount: 0,
            firstUsed: Date.now(),
            lastUsed: Date.now()
          }
        });
        statMessages.textContent = '0';
        statMsgBreakdown.textContent = '0 in · 0 out';
        statWords.textContent = '0';
        statChars.textContent = '0';
        statTimeSaved.textContent = '0s';
      }
    }
  });

  // 6. Live Real-Time Storage Listener
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') {
      chrome.storage.local.get([
        'enabled',
        'autoTranslateIncoming',
        'autoTranslateOutgoing',
        'provider',
        'deeplApiKey',
        'stats',
        'updateInfo'
      ]).then(updateUI);
    }
  });
});
