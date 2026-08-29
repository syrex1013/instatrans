/**
 * Instagram DM Translator - Options Page Controller
 * Manages translation provider settings, API key configuration, and Google Analytics.
 */

document.addEventListener('DOMContentLoaded', async () => {
  const providerRadios = document.querySelectorAll('input[name="provider"]');
  const optFree = document.getElementById('optFree');
  const optDeepL = document.getElementById('optDeepL');
  const deeplKeySection = document.getElementById('deeplKeySection');
  const apiKeyInput = document.getElementById('apiKey');
  const toggleKeyVisibilityBtn = document.getElementById('toggleKeyVisibility');
  const testKeyBtn = document.getElementById('testKeyBtn');
  const keyTierBadge = document.getElementById('keyTierBadge');
  const extensionEnabledCheckbox = document.getElementById('extensionEnabled');
  const autoIncomingCheckbox = document.getElementById('autoIncoming');
  const autoOutgoingCheckbox = document.getElementById('autoOutgoing');
  const grammarFixCheckbox = document.getElementById('grammarFixEnabled');
  const saveBtn = document.getElementById('saveBtn');
  const statusMessage = document.getElementById('statusMessage');

  // Track options page view in GA4
  if (typeof Analytics !== 'undefined' && Analytics.trackPageView) {
    Analytics.trackPageView('Extension Options', '/options.html');
  }

  // Load existing settings
  try {
    const settings = await chrome.storage.local.get([
      'provider',
      'deeplApiKey',
      'enabled',
      'autoTranslateIncoming',
      'autoTranslateOutgoing',
      'grammarFixEnabled'
    ]);

    const currentProvider = settings.provider || 'free';
    setProviderSelection(currentProvider);

    if (settings.deeplApiKey) {
      apiKeyInput.value = settings.deeplApiKey;
      updateKeyTierBadge(settings.deeplApiKey);
    }

    extensionEnabledCheckbox.checked = settings.enabled !== undefined ? settings.enabled : true;
    autoIncomingCheckbox.checked = settings.autoTranslateIncoming !== undefined ? settings.autoTranslateIncoming : true;
    autoOutgoingCheckbox.checked = settings.autoTranslateOutgoing !== undefined ? settings.autoTranslateOutgoing : true;
    grammarFixCheckbox.checked = settings.grammarFixEnabled !== undefined ? settings.grammarFixEnabled : true;
  } catch (error) {
    console.error('[Instagram Translator] Error loading settings:', error);
    showStatus('Failed to load settings from storage.', 'error');
  }

  function getSelectedProvider() {
    const checked = document.querySelector('input[name="provider"]:checked');
    return checked ? checked.value : 'free';
  }

  function setProviderSelection(provider) {
    providerRadios.forEach((radio) => {
      radio.checked = (radio.value === provider);
    });

    if (provider === 'deepl') {
      optDeepL.classList.add('selected');
      optFree.classList.remove('selected');
      deeplKeySection.style.display = 'block';
    } else {
      optFree.classList.add('selected');
      optDeepL.classList.remove('selected');
      deeplKeySection.style.display = 'none';
    }
  }

  providerRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      const p = getSelectedProvider();
      setProviderSelection(p);
      if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
        Analytics.trackEvent('provider_switch', { provider: p });
      }
    });
  });

  optFree.addEventListener('click', () => {
    setProviderSelection('free');
    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      Analytics.trackEvent('provider_switch', { provider: 'free' });
    }
  });

  optDeepL.addEventListener('click', () => {
    setProviderSelection('deepl');
    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      Analytics.trackEvent('provider_switch', { provider: 'deepl' });
    }
  });

  // Update tier badge on input change
  apiKeyInput.addEventListener('input', () => {
    updateKeyTierBadge(apiKeyInput.value);
  });

  // Toggle key visibility
  toggleKeyVisibilityBtn.addEventListener('click', () => {
    if (apiKeyInput.type === 'password') {
      apiKeyInput.type = 'text';
      toggleKeyVisibilityBtn.textContent = '🔒';
    } else {
      apiKeyInput.type = 'password';
      toggleKeyVisibilityBtn.textContent = '👁️';
    }
  });

  // Test Live Translation Connection
  testKeyBtn.addEventListener('click', async () => {
    const provider = getSelectedProvider();
    const key = apiKeyInput.value.trim();

    if (provider === 'deepl' && !key) {
      showStatus('Please enter your DeepL API key or select the Free engine.', 'error');
      apiKeyInput.focus();
      return;
    }

    testKeyBtn.disabled = true;
    testKeyBtn.textContent = 'Testing Translation...';
    showStatus('Running live test translation...', 'normal');

    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      Analytics.trackEvent('test_connection_clicked', { provider });
    }

    try {
      let translated = null;

      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        const response = await chrome.runtime.sendMessage({
          type: 'TRANSLATE',
          text: 'Hello world, how are you?',
          sourceLang: 'EN',
          targetLang: 'PL',
          provider: provider,
          apiKey: key,
          skipStats: true
        });
        if (response && response.success) {
          translated = response.translatedText;
        }
      } else if (typeof Translator !== 'undefined' && Translator.translate) {
        translated = await Translator.translate('Hello world, how are you?', 'EN', 'PL', key, provider);
      }

      if (translated) {
        const providerLabel = provider === 'deepl' ? 'DeepL' : 'Free Engine (Google)';
        showStatus(`✓ ${providerLabel} translated: "Hello world, how are you?" → "${translated}"`, 'success');
      } else {
        showStatus('✗ Translation test failed. Please check network connection or API key.', 'error');
      }
    } catch (err) {
      showStatus(`✗ Translation test failed: ${err.message}`, 'error');
    } finally {
      testKeyBtn.disabled = false;
      testKeyBtn.textContent = '⚡ Test Live Translation';
    }
  });

  // Save Settings
  saveBtn.addEventListener('click', async () => {
    const provider = getSelectedProvider();
    const key = apiKeyInput.value.trim();
    const enabled = extensionEnabledCheckbox.checked;
    const autoTranslateIncoming = autoIncomingCheckbox.checked;
    const autoTranslateOutgoing = autoOutgoingCheckbox.checked;
    const grammarFixEnabled = grammarFixCheckbox.checked;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    if (typeof Analytics !== 'undefined' && Analytics.trackEvent) {
      Analytics.trackEvent('save_settings_clicked', { provider, enabled });
    }

    try {
      await chrome.storage.local.set({
        provider,
        deeplApiKey: key,
        enabled,
        autoTranslateIncoming,
        autoTranslateOutgoing,
        grammarFixEnabled
      });

      showStatus('✓ Settings saved successfully!', 'success');
    } catch (err) {
      console.error('[Instagram Translator] Error saving settings:', err);
      showStatus(`Failed to save settings: ${err.message}`, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = '💾 Save Settings';
    }
  });

  function updateKeyTierBadge(key) {
    const trimmed = key ? key.trim() : '';
    if (!trimmed) {
      keyTierBadge.innerHTML = 'Free API keys end with <code>:fx</code>.';
      keyTierBadge.style.color = '';
      return;
    }

    if (trimmed.endsWith(':fx')) {
      keyTierBadge.innerHTML = '✨ <strong>DeepL Free Tier Key</strong> detected';
      keyTierBadge.style.color = 'var(--primary)';
    } else {
      keyTierBadge.innerHTML = '⚡ <strong>DeepL Pro Tier Key</strong> detected';
      keyTierBadge.style.color = '#833AB4';
    }
  }

  function showStatus(text, type) {
    statusMessage.textContent = text;
    statusMessage.className = 'status-msg';

    if (type === 'success') {
      statusMessage.classList.add('success');
    } else if (type === 'error') {
      statusMessage.classList.add('error');
    } else {
      statusMessage.style.display = 'block';
      statusMessage.style.backgroundColor = 'var(--border)';
      statusMessage.style.color = 'var(--text)';
    }

    if (type === 'success') {
      setTimeout(() => {
        if (statusMessage.classList.contains('success')) {
          statusMessage.style.display = 'none';
        }
      }, 5000);
    }
  }
});
