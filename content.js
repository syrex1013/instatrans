/**
 * Instagram DM Translator - Content Script (High-Performance Real-Time Engine)
 * Automatically translates ONLY genuine chat messages in the active Instagram DM conversation.
 * Handles multi-layout Instagram DM threads across accounts and PCs,
 * proxies all translation requests through background.js with persistent 0ms storage caching,
 * and translates incoming English messages live in real time as they arrive.
 */

(function () {
  'use strict';

  if (window.__IG_TRANSLATOR_INITIALIZED__) {
    return;
  }
  window.__IG_TRANSLATOR_INITIALIZED__ = true;

  const LOG_PREFIX = '[Instagram DM Translator]';

  function logDebug(message, ...args) {
    console.log(`${LOG_PREFIX} ${message}`, ...args);
  }

  function logInfo(message, ...args) {
    console.info(`${LOG_PREFIX} ${message}`, ...args);
  }

  function logWarn(message, ...args) {
    console.warn(`${LOG_PREFIX} ${message}`, ...args);
  }

  function logError(message, ...args) {
    console.error(`${LOG_PREFIX} ${message}`, ...args);
  }

  logInfo('Initializing CORS-free live message translator (v1.2.7)...');

  // State
  let settings = {
    provider: 'free',
    deeplApiKey: '',
    enabled: true,
    autoTranslateIncoming: true,
    autoTranslateOutgoing: true,
    grammarFixEnabled: true
  };

  let isPerformingAutoTranslation = false;
  let bypassSendIntercept = false;

  let rootObserver = null;
  let currentUrl = window.location.href;
  let isScanning = false;
  let scanScheduled = false;

  let cachedInput = null;
  let cachedToggleBtn = null;

  let processedElements = new WeakSet();
  const inFlightTranslations = new Set();
  let lastScrollY = 0;
  let scrollTimeout = null;

  // Scroll detection for virtualized message lists
  window.addEventListener('scroll', () => {
    const currentScrollY = window.scrollY;
    const scrollDelta = Math.abs(currentScrollY - lastScrollY);
    
    // Trigger scan on significant scroll (more than 100px)
    if (scrollDelta > 100 && settings.enabled && settings.autoTranslateIncoming) {
      if (scrollTimeout) clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        scanDirectMessages();
      }, 150);
    }
    
    lastScrollY = currentScrollY;
  }, { passive: true });

  // ==========================================================================
  // 1. Settings & Storage Management
  // ==========================================================================

  async function loadSettings() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        const stored = await chrome.storage.local.get([
          'provider',
          'deeplApiKey',
          'enabled',
          'autoTranslateIncoming',
          'autoTranslateOutgoing',
          'grammarFixEnabled'
        ]);

        settings = {
          provider: stored.provider || 'free',
          deeplApiKey: stored.deeplApiKey || '',
          enabled: stored.enabled !== undefined ? stored.enabled : true,
          autoTranslateIncoming: stored.autoTranslateIncoming !== undefined ? stored.autoTranslateIncoming : true,
          autoTranslateOutgoing: stored.autoTranslateOutgoing !== undefined ? stored.autoTranslateOutgoing : true,
          grammarFixEnabled: stored.grammarFixEnabled !== undefined ? stored.grammarFixEnabled : true
        };
      }
    } catch (err) {
      console.warn('[Instagram DM Translator] Failed to load settings:', err);
    }
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') {
        if (changes.provider) settings.provider = changes.provider.newValue || 'free';
        if (changes.deeplApiKey) settings.deeplApiKey = changes.deeplApiKey.newValue || '';
        if (changes.enabled !== undefined) {
          settings.enabled = changes.enabled.newValue;
          updateToggleButtonUI();
          if (settings.enabled) {
            scheduleMessageScan(0);
          }
        }
        if (changes.autoTranslateIncoming !== undefined) {
          settings.autoTranslateIncoming = changes.autoTranslateIncoming.newValue;
          if (settings.enabled && settings.autoTranslateIncoming) {
            scheduleMessageScan(0);
          }
        }
        if (changes.autoTranslateOutgoing !== undefined) {
          settings.autoTranslateOutgoing = changes.autoTranslateOutgoing.newValue;
        }
        if (changes.grammarFixEnabled !== undefined) {
          settings.grammarFixEnabled = changes.grammarFixEnabled.newValue;
        }
      }
    });
  }

  // ==========================================================================
  // 2. URL Detection
  // ==========================================================================

  function isInstagramDMPage() {
    const pathname = window.location.pathname;
    return pathname.startsWith('/direct/') || pathname.includes('/direct/t/') || pathname.includes('/direct/');
  }

  // ==========================================================================
  // 3. Strict Non-Message & Date/System Filter
  // ==========================================================================

  function isNonMessageText(text) {
    if (!text || typeof text !== 'string') return true;
    const trimmed = text.trim();
    if (trimmed.length < 2) return true;

    // Reject pure emojis / symbols / punctuation / numbers without letters
    const withoutEmojis = trimmed.replace(/[\p{Emoji}\p{Symbol}\p{Punctuation}\s\d]/gu, '');
    if (withoutEmojis.length === 0) return true;

    const norm = trimmed.replace(/[\s\u202F\u00A0]+/g, ' ');

    // Single timestamps: "4:08 PM", "10:20 PM", "17:36", "5:36 PM"
    if (/^\d{1,2}:\d{2}(\s?[AP]M)?$/i.test(norm)) return true;

    // Durations: "1d", "3w", "5w", "10w", "13w", "2h", "5m", "10s", "1 yr"
    if (/^\d+\s*(s|m|h|d|w|mo|y|min|sec|godz|dni|tyg|rok|lata|lat|temu)(\s*[·•].*)?$/i.test(norm)) return true;

    // Relative dates: "Yesterday", "Today", "Dzisiaj", "Wczoraj", "Just now", "Teraz"
    if (/^(yesterday|today|dzisiaj|wczoraj|just now|teraz)(,\s*\d{1,2}:\d{2}(\s?[AP]M)?)?$/i.test(norm)) return true;

    // Day + time e.g. "Thu 10:20 PM", "Czw. 22:20", "Wed 8:00 AM", "Mon 12:00"
    if (/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Pon|Wt|Śr|Czw|Pt|Sob|Niedz|Poniedziałek|Wtorek|Środa|Czwartek|Piątek|Sobota|Niedziela)[,.]?\s*\d{1,2}:\d{2}(\s?[AP]M)?$/i.test(norm)) return true;

    // Full date strings: "Aug 8, 2026, 4:08 PM", "8 sierpnia 2026, 17:36", "Jan 15, 3:45 PM", "Aug 8, 2026"
    if (/(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Sty|Lut|Mar|Kwi|Maj|Cze|Lip|Sie|Wrz|Paź|Lis|Gru|stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia)/i.test(norm) &&
        (/\b\d{1,2}\b/.test(norm) || /\b\d{4}\b/.test(norm)) &&
        (norm.length < 45 && !/[.!?].+\w+/i.test(norm))) {
      return true;
    }

    // System notifications: "Agnieszka Dacka sent 10 photos", "Reacted to story", "Liked a message"
    if (/\b(sent\s+(\d+\s+)?(photos?|videos?|attachments?|audio)|sent\s+an\s+attachment|reacted\s+(to|\S+\s+to)|liked\s+a\s+message|shared\s+a\s+(post|story|reel)|started\s+a\s+(video|voice|audio)\s+call|missed\s+(video|audio|voice)?\s*call|przesłał[a-z]*\s+(\d+\s+)?(zdjęć|zdjęcie|film|załącznik)|wysłał[a-z]*\s+(\d+\s+)?(zdjęć|zdjęcie|film|załącznik)|zareagował[a-z]*\s+na)\b/i.test(norm)) {
      return true;
    }

    // Status indicators & reply headers
    if (/^(active\s+(now|\d+\s*\w+\s+ago)|aktywny(\(a\))?\s+(teraz|\d+\s*\w+\s+temu)|seen|wyświetlono)$/i.test(trimmed)) {
      return true;
    }
    if (/^(replying to|odpowiedź dla|odpowiedź na|replied to|odpowiedział[a-z]* na)\s+.*$/i.test(trimmed)) {
      return true;
    }

    // UI tab names, placeholders, labels
    if (/^(Primary|General|Requests(\s*\(\d+\))?|Podstawowy|Ogólny|Zapytania(\s*\(\d+\))?|Zapytanie|Search|Szukaj|Your note|Twoja notatka|Messages|Wiadomości|Chats|Czaty|Active now|Aktywny teraz|Seen|Wyświetlono|Current obsession\.\.\.)$/i.test(trimmed)) {
      return true;
    }

    return false;
  }

  function isNonChatContainer(element) {
    if (!element) return true;

    // 1. Exclude main navigation sidebar, headers, footer, composer
    if (element.closest('nav, aside, [role="navigation"], header, [role="banner"], footer, form, [contenteditable="true"], [role="textbox"], .ig-translator-toggle-wrapper, .ig-translator-message-box, .ig-translator-toast')) {
      return true;
    }

    // 2. Exclude notes shelf and story trays
    if (element.closest('[aria-label*="note" i], [aria-label*="notatka" i], [aria-label*="story" i], [aria-label*="relacj" i]')) {
      return true;
    }

    // 3. Exclude interactive buttons, links, profile links, and avatars
    if (element.closest('button, input, textarea, [aria-label*="profile" i], [aria-label*="profil" i]')) {
      return true;
    }

    // 4. Exclude sidebar conversation thread list if present
    if (element.closest('[data-pagelet="IGDThreadList"]')) {
      return true;
    }

    return false;
  }

  // ==========================================================================
  // 4. Translation Helper (Guaranteed CORS-Free via Background Proxy + Cache)
  // ==========================================================================

  async function translateText(text, sourceLang, targetLang, isOutgoing = false) {
    if (!text || !text.trim()) return null;

    // 1. Always proxy through Background Service Worker to leverage persistent storage cache & bypass CSP
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        const response = await chrome.runtime.sendMessage({
          type: 'TRANSLATE',
          text,
          sourceLang,
          targetLang,
          provider: settings.provider,
          apiKey: settings.deeplApiKey,
          grammarFixEnabled: settings.grammarFixEnabled !== undefined ? settings.grammarFixEnabled : true,
          isOutgoing: !!isOutgoing
        });

        if (response && response.success && response.translatedText) {
          return response.translatedText;
        }
      }
    } catch (e) {
      logWarn('Background translation proxy error:', e);
    }

    // 2. Local fallback if extension runtime message port is temporarily disconnected
    if (typeof Translator !== 'undefined' && Translator.translate) {
      try {
        const grammarOn = settings.grammarFixEnabled !== undefined ? settings.grammarFixEnabled : true;
        const result = Translator.translateAndFix
          ? await Translator.translateAndFix(text, sourceLang, targetLang, settings.deeplApiKey, settings.provider, grammarOn)
          : await Translator.translate(text, sourceLang, targetLang, settings.deeplApiKey, settings.provider);
        if (result) return result;
      } catch (err) {
        logError('In-page translation error:', err);
      }
    }

    return null;
  }

  // ==========================================================================
  // 5. Genuine Message Bubble Detection & Real-Time Translation
  // ==========================================================================

  function isEmojiImage(img) {
    if (!img || img.tagName !== 'IMG') return false;
    const src = img.getAttribute('src') || '';
    const alt = img.getAttribute('alt') || '';

    // 1. Emoji CDN source pattern
    if (src.includes('emoji.php') || src.includes('/emoji/') || src.includes('images/emoji')) {
      return true;
    }

    // 2. Alt attribute contains unicode emoji and image is icon-sized (<= 32px)
    const isEmojiAlt = alt && alt.length <= 8 && /^[\p{Emoji}\p{Symbol}\p{Punctuation}\s]+$/u.test(alt);
    const w = parseInt(img.getAttribute('width') || (img.style && img.style.width) || '0', 10);
    const h = parseInt(img.getAttribute('height') || (img.style && img.style.height) || '0', 10);
    const isIconSized = (w > 0 && w <= 32) || (h > 0 && h <= 32);

    return !!(isEmojiAlt && (isIconSized || !w));
  }

  function extractMessageText(element) {
    if (!element) return '';

    if (element.classList && (
      element.classList.contains('ig-translator-message-box') ||
      element.classList.contains('ig-translator-toggle-wrapper') ||
      element.classList.contains('ig-translator-toast')
    )) {
      return '';
    }

    let text = '';
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.nodeValue;
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node;
        if (el.classList && (
          el.classList.contains('ig-translator-message-box') ||
          el.classList.contains('ig-translator-toggle-wrapper') ||
          el.classList.contains('ig-translator-toast')
        )) {
          return;
        }
        // Skip reaction badges / pills
        if (el.getAttribute('role') === 'button' && (el.getAttribute('aria-label') || '').toLowerCase().includes('reaction')) {
          return;
        }
        // If it is an emoji <img>
        if (el.tagName === 'IMG') {
          if (isEmojiImage(el)) {
            const alt = el.getAttribute('alt');
            if (alt) text += alt;
          }
          return;
        }
        // If line break
        if (el.tagName === 'BR') {
          text += '\n';
          return;
        }
        const children = el.childNodes;
        for (let i = 0; i < children.length; i++) {
          walk(children[i]);
        }
      }
    };

    walk(element);
    return text.trim();
  }

  function isOutgoingBubble(element) {
    if (!element) return false;
    let current = element;
    while (current && current !== document.body) {
      const aria = (current.getAttribute('aria-label') || '').toLowerCase();
      if (aria.includes('you sent') || aria.includes('sent by you') || aria.includes('wysłano przez ciebie') || aria.includes('twoja wiadomość')) {
        return true;
      }
      const style = window.getComputedStyle ? window.getComputedStyle(current) : null;
      if (style) {
        if (style.justifyContent === 'flex-end' || style.alignSelf === 'flex-end' || style.alignItems === 'flex-end') {
          return true;
        }
        const bg = style.backgroundColor;
        if (bg && (bg.includes('rgb(55, 151, 240)') || bg.includes('rgb(0, 149, 246)') || bg.includes('rgb(64, 93, 230)'))) {
          return true;
        }
      }
      current = current.parentElement;
    }
    return false;
  }

  function findMessageBubbleAnchor(textElement) {
    if (!textElement) return null;

    let anchor = textElement;
    let parent = anchor.parentElement;

    while (parent && (typeof document === 'undefined' || parent !== document.body)) {
      // If parent is a structural message bubble or row container, stop
      const role = parent.getAttribute('role');
      if (role === 'presentation' || role === 'row' || role === 'listitem' || role === 'gridcell' || role === 'none') {
        break;
      }

      // Walk up while parent is an inline text wrapper or single-child container
      const isInlineWrapper = parent.getAttribute('dir') === 'auto' || 
                              (parent.children && parent.children.length === 1);
      if (isInlineWrapper) {
        anchor = parent;
        parent = anchor.parentElement;
      } else {
        break;
      }
    }

    return {
      anchorElement: anchor,
      parentElement: anchor.parentElement || textElement.parentElement
    };
  }

  function createTranslationBox(translatedText, isOutgoing) {
    const translationBox = document.createElement('div');
    translationBox.className = `ig-translator-message-box ${isOutgoing ? 'ig-outgoing' : 'ig-incoming'}`;
    translationBox.dataset.igTranslated = 'true';

    const badge = document.createElement('span');
    badge.className = 'ig-translator-badge';
    badge.innerHTML = '<svg class="ig-translator-flag-svg" viewBox="0 0 640 480" width="13" height="9.5" aria-hidden="true"><g fill-rule="evenodd"><path fill="#ffffff" d="M640 0H0v240h640z"/><path fill="#dc143c" d="M640 240H0v240h640z"/></g></svg>PL:';

    const textSpan = document.createElement('span');
    textSpan.className = 'ig-translator-translated-text';
    textSpan.textContent = translatedText;

    translationBox.appendChild(badge);
    translationBox.appendChild(textSpan);
    return translationBox;
  }

  async function processMessageElement(element) {
    if (!settings.enabled || !settings.autoTranslateIncoming) return;
    if (!element || element.nodeType !== Node.ELEMENT_NODE) return;

    // Skip already processed elements
    if (processedElements.has(element) || element.dataset.igTranslated === 'true') return;

    // 1. MUST NOT BE in sidebar, header, notes, or composer
    if (isNonChatContainer(element)) {
      processedElements.add(element);
      element.dataset.igTranslated = 'true';
      return;
    }

    // Skip if an ancestor or this element already has a translation box
    if (element.closest('.ig-translator-message-box') || element.querySelector('.ig-translator-message-box')) {
      processedElements.add(element);
      element.dataset.igTranslated = 'true';
      return;
    }

    // Check if element has a child [dir="auto"] that contains the same message
    // If so, skip the outer wrapper and let the child leaf element be processed
    const childDir = element.querySelector('div[dir="auto"], span[dir="auto"], p[dir="auto"]');
    if (childDir && childDir !== element) {
      const childText = extractMessageText(childDir);
      const parentText = extractMessageText(element);
      if (childText && childText === parentText) {
        return;
      }
    }

    const text = extractMessageText(element);
    if (!text || text.length < 2 || text.length > 3000) return;

    if (isNonMessageText(text)) {
      logDebug(`Skipping non-message text: "${text.slice(0, 35)}${text.length > 35 ? '...' : ''}"`);
      processedElements.add(element);
      element.dataset.igTranslated = 'true';
      return;
    }

    // Language detection: if already Polish, skip
    const isPol = (typeof Translator !== 'undefined' && Translator.isPolish) ? 
      Translator.isPolish(text) : 
      /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(text);

    if (isPol) {
      logDebug(`Skipping Polish message: "${text.slice(0, 35)}${text.length > 35 ? '...' : ''}"`);
      processedElements.add(element);
      element.dataset.igTranslated = 'true';
      return;
    }

    // Avoid duplicate simultaneous requests for same text
    if (inFlightTranslations.has(text)) return;
    inFlightTranslations.add(text);

    logDebug(`🌐 Requesting translation [EN -> PL]: "${text.slice(0, 45)}${text.length > 45 ? '...' : ''}"`);

    try {
      const startTime = Date.now();
      const translated = await translateText(text, 'EN', 'PL', false);
      inFlightTranslations.delete(text);

      if (translated && translated.trim() && translated.trim().toLowerCase() !== text.toLowerCase()) {
        const anchorInfo = findMessageBubbleAnchor(element);
        if (!anchorInfo || !anchorInfo.anchorElement || !anchorInfo.parentElement) return;

        const { anchorElement, parentElement } = anchorInfo;

        if (!element.isConnected || !parentElement.isConnected) return;
        if (parentElement.querySelector('.ig-translator-message-box')) return;

        const isOutgoing = isOutgoingBubble(anchorElement);
        const translationBox = createTranslationBox(translated.trim(), isOutgoing);

        if (anchorElement.nextSibling) {
          parentElement.insertBefore(translationBox, anchorElement.nextSibling);
        } else {
          parentElement.appendChild(translationBox);
        }

        processedElements.add(element);
        processedElements.add(anchorElement);
        element.dataset.igTranslated = 'true';
        anchorElement.dataset.igTranslated = 'true';

        const elapsed = Date.now() - startTime;
        logDebug(`✨ Translated [EN -> PL] (${elapsed}ms): "${text.slice(0, 30)}..." → "${translated.trim().slice(0, 30)}..."`);
      } else {
        logWarn(`Translation returned empty/same for: "${text.slice(0, 35)}..."`);
      }
    } catch (err) {
      inFlightTranslations.delete(text);
      logError('Error translating message bubble:', err);
    }
  }

  function scanSubtreeForMessages(rootElement) {
    if (!rootElement || !settings.enabled || !settings.autoTranslateIncoming) return;

    if (rootElement.nodeType === Node.ELEMENT_NODE) {
      if (rootElement.matches && rootElement.matches('div[dir="auto"], span[dir="auto"], p[dir="auto"]')) {
        processMessageElement(rootElement);
      }
    }

    const elements = rootElement.querySelectorAll ? 
      rootElement.querySelectorAll('div[dir="auto"]:not([data-ig-translated]), span[dir="auto"]:not([data-ig-translated]), p[dir="auto"]:not([data-ig-translated])') : 
      [];

    for (let i = 0; i < elements.length; i++) {
      processMessageElement(elements[i]);
    }
  }

  function scanDirectMessages() {
    if (isScanning || !settings.enabled || !settings.autoTranslateIncoming) {
      return;
    }

    if (!isInstagramDMPage()) return;

    isScanning = true;
    try {
      const main = document.querySelector('[data-pagelet="IGDMessageList"]') ||
                   document.querySelector('div[role="main"]') || 
                   document.querySelector('main') || 
                   document.body;

      const elements = main.querySelectorAll('div[dir="auto"]:not([data-ig-translated]), span[dir="auto"]:not([data-ig-translated]), p[dir="auto"]:not([data-ig-translated])');

      if (elements.length > 0) {
        logDebug(`🔍 Scanning chat messages: found ${elements.length} candidate element(s)`);
      }

      for (let i = 0; i < elements.length; i++) {
        processMessageElement(elements[i]);
      }
    } finally {
      isScanning = false;
    }
  }

  function scheduleMessageScan(delay = 30) {
    if (scanScheduled) return;
    scanScheduled = true;

    setTimeout(() => {
      scanScheduled = false;
      scanDirectMessages();
    }, delay);
  }

  // ==========================================================================
  // 6. Outgoing Message Interception & Clean Replacement (Polish -> English)
  // ==========================================================================

  function findMessageInput() {
    if (cachedInput && cachedInput.isConnected) {
      return cachedInput;
    }

    const composer = document.querySelector('[data-pagelet="IGDComposerForCannes"]') ||
                     document.querySelector('div[role="main"] footer') ||
                     document.querySelector('footer') ||
                     document.querySelector('form') ||
                     document;

    const input = composer.querySelector('div[contenteditable="true"][data-lexical-editor="true"]') ||
                  composer.querySelector('div[contenteditable="true"][role="textbox"]') ||
                  composer.querySelector('div[contenteditable="true"]') ||
                  composer.querySelector('textarea');

    if (input) {
      cachedInput = input;
    }
    return input;
  }

  function findSendButton() {
    const input = findMessageInput();
    if (!input) return null;

    const formOrContainer = input.closest('[data-pagelet="IGDComposerForCannes"]') ||
                            input.closest('form') || 
                            input.closest('[role="region"]') || 
                            input.parentElement.parentElement;

    if (!formOrContainer) return null;

    const buttons = formOrContainer.querySelectorAll('div[role="button"], button');
    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i];
      const aria = (b.getAttribute('aria-label') || '').toLowerCase();
      const text = (b.textContent || '').trim().toLowerCase();
      if (text === 'send' || text === 'wyślij' || aria === 'send' || aria === 'wyślij') {
        return b;
      }
    }
    return null;
  }

  function setInputText(inputElement, text) {
    if (!inputElement) return;

    inputElement.focus();

    try {
      // 1. Position cursor at the end of the text in the editor
      const sel = window.getSelection();
      sel.removeAllRanges();
      const range = document.createRange();
      range.selectNodeContents(inputElement);
      range.collapse(false);
      sel.addRange(range);

      // 2. Clear Lexical's internal AST buffer by executing delete sequence
      const currentText = (inputElement.textContent || inputElement.innerText || '').trim();
      const deleteCount = Math.max(currentText.length + 10, 50);

      document.execCommand('selectAll', false, null);
      document.execCommand('delete', false, null);

      for (let i = 0; i < deleteCount; i++) {
        document.execCommand('delete', false, null);
        inputElement.dispatchEvent(new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          composed: true,
          inputType: 'deleteContentBackward'
        }));
      }

      // 3. Clear DOM paragraph container to ensure zero residual text
      const p = inputElement.querySelector('p') || inputElement;
      p.innerHTML = '';

      // 4. Insert the new translated English text ONCE
      const inserted = document.execCommand('insertText', false, text);

      // 5. If insertText wasn't processed by Lexical, construct clean data-lexical-text span
      if (!inserted || (inputElement.textContent || '').trim() !== text.trim()) {
        p.innerHTML = '';
        const textSpan = document.createElement('span');
        textSpan.setAttribute('data-lexical-text', 'true');
        textSpan.textContent = text;
        p.appendChild(textSpan);

        const finalSel = window.getSelection();
        finalSel.removeAllRanges();
        const finalRange = document.createRange();
        finalRange.selectNodeContents(textSpan);
        finalRange.collapse(false);
        finalSel.addRange(finalRange);

        inputElement.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          composed: true,
          inputType: 'insertText',
          data: text
        }));
      }
    } catch (e) {
      console.warn('[Instagram DM Translator] setInputText error:', e);
      inputElement.textContent = text;
    }
  }

  async function rewriteAndSend(inputElement, sendActionFn) {
    if (isPerformingAutoTranslation) {
      return false;
    }

    const currentText = (inputElement.textContent || inputElement.innerText || '').trim();
    if (!currentText) return false;

    const isPol = (typeof Translator !== 'undefined' && Translator.isPolish) ? 
      Translator.isPolish(currentText) : 
      /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/i.test(currentText);

    if (!isPol) {
      return false;
    }

    isPerformingAutoTranslation = true;
    showInputTranslatingIndicator(true);

    try {
      console.log(`[Instagram DM Translator] Translating Polish message: "${currentText}"`);
      const translated = await translateText(currentText, 'PL', 'EN', true);
      
      if (translated && translated.trim() && translated.trim().toLowerCase() !== currentText.toLowerCase()) {
        const englishText = translated.trim();
        console.log(`[Instagram DM Translator] Replacing input text with: "${englishText}"`);
        
        setInputText(inputElement, englishText);

        await new Promise(resolve => setTimeout(resolve, 100));

        bypassSendIntercept = true;
        
        if (typeof sendActionFn === 'function') {
          sendActionFn();
        } else {
          const sendBtn = findSendButton();
          if (sendBtn) {
            sendBtn.click();
          } else {
            const enterEvent = new KeyboardEvent('keydown', {
              key: 'Enter',
              code: 'Enter',
              keyCode: 13,
              which: 13,
              bubbles: true,
              cancelable: true,
              composed: true
            });
            inputElement.dispatchEvent(enterEvent);
          }
        }

        setTimeout(() => {
          bypassSendIntercept = false;
        }, 400);

        return true;
      }
    } catch (e) {
      console.error('[Instagram DM Translator] Failed to translate outgoing text:', e);
    } finally {
      isPerformingAutoTranslation = false;
      showInputTranslatingIndicator(false);
    }

    return false;
  }

  function showInputTranslatingIndicator(show) {
    const toggleBtn = cachedToggleBtn || document.querySelector('.ig-translator-toggle-btn');
    if (toggleBtn) {
      if (show) {
        if (!toggleBtn.querySelector('.ig-translator-spinner')) {
          const spinner = document.createElement('span');
          spinner.className = 'ig-translator-spinner';
          toggleBtn.appendChild(spinner);
        }
      } else {
        const spinner = toggleBtn.querySelector('.ig-translator-spinner');
        if (spinner) spinner.remove();
      }
    }
  }

  // ==========================================================================
  // Single Global Capture Listeners (Guaranteed Single-Execution)
  // ==========================================================================

  // 1. Single Global Keydown Capture
  window.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    if (bypassSendIntercept || isPerformingAutoTranslation) return;
    if (!settings.enabled || !settings.autoTranslateOutgoing) return;

    const active = document.activeElement;
    const isComposer = active && (
      active.isContentEditable ||
      active.getAttribute('contenteditable') === 'true' ||
      active.getAttribute('role') === 'textbox' ||
      active.closest('[data-pagelet="IGDComposerForCannes"]') ||
      active.closest('form')
    );

    if (!isComposer) return;

    const input = active.isContentEditable ? active : findMessageInput();
    if (!input) return;

    const currentText = (input.textContent || input.innerText || '').trim();
    if (!currentText) return;

    const isPol = (typeof Translator !== 'undefined' && Translator.isPolish) ? 
      Translator.isPolish(currentText) : 
      /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/i.test(currentText);

    if (isPol) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      await rewriteAndSend(input);
    }
  }, true);

  // 2. Single Global Click Capture on Send Button
  window.addEventListener('click', async (e) => {
    if (bypassSendIntercept || isPerformingAutoTranslation) return;
    if (!settings.enabled || !settings.autoTranslateOutgoing) return;

    const target = e.target;
    if (!target) return;

    const sendBtn = target.closest ? target.closest('div[role="button"], button') : null;
    if (!sendBtn) return;

    const aria = (sendBtn.getAttribute('aria-label') || '').toLowerCase();
    const text = (sendBtn.textContent || '').trim().toLowerCase();
    const isSend = text === 'send' || text === 'wyślij' || aria === 'send' || aria === 'wyślij';

    if (isSend) {
      const input = findMessageInput();
      if (!input) return;

      const currentText = (input.textContent || input.innerText || '').trim();
      if (!currentText) return;

      const isPol = (typeof Translator !== 'undefined' && Translator.isPolish) ? 
        Translator.isPolish(currentText) : 
        /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/i.test(currentText);

      if (isPol) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        await rewriteAndSend(input, () => {
          sendBtn.click();
        });
      }
    }
  }, true);

  // 3. Pointerdown on Send Button
  window.addEventListener('pointerdown', (e) => {
    if (bypassSendIntercept || isPerformingAutoTranslation) return;
    if (!settings.enabled || !settings.autoTranslateOutgoing) return;

    const target = e.target;
    const sendBtn = target && target.closest ? target.closest('div[role="button"], button') : null;
    if (!sendBtn) return;

    const aria = (sendBtn.getAttribute('aria-label') || '').toLowerCase();
    const text = (sendBtn.textContent || '').trim().toLowerCase();
    const isSend = text === 'send' || text === 'wyślij' || aria === 'send' || aria === 'wyślij';

    if (isSend) {
      const input = findMessageInput();
      if (input) {
        input.focus();
      }
    }
  }, true);

  // ==========================================================================
  // 7. Floating Toggle Button Injection (Seamless Composer Alignment)
  // ==========================================================================

  function updateToggleButtonUI() {
    const btn = cachedToggleBtn || document.querySelector('.ig-translator-toggle-btn');
    if (!btn) return;

    if (settings.enabled) {
      btn.className = 'ig-translator-toggle-btn ig-translator-active';
      btn.innerHTML = '<span class="ig-translator-toggle-icon">⇄</span> <span>PL⇄EN</span> <span class="ig-translator-status-dot"></span>';
      btn.title = 'Instagram DM Translator: ACTIVE (Click to disable)';
    } else {
      btn.className = 'ig-translator-toggle-btn ig-translator-inactive';
      btn.innerHTML = '<span class="ig-translator-toggle-icon">⇄</span> <span>Off</span> <span class="ig-translator-status-dot"></span>';
      btn.title = 'Instagram DM Translator: OFF (Click to enable)';
    }
  }

  function injectToggleButton() {
    if (!isInstagramDMPage()) return;
    if (document.querySelector('.ig-translator-toggle-wrapper')) {
      updateToggleButtonUI();
      return;
    }

    const input = findMessageInput();
    if (!input) return;

    const composer = input.closest('[data-pagelet="IGDComposerForCannes"]') ||
                     input.closest('form') || 
                     input.closest('[role="region"]') || 
                     input.parentElement.parentElement;

    if (!composer) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'ig-translator-toggle-wrapper';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ig-translator-toggle-btn';

    button.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      settings.enabled = !settings.enabled;
      updateToggleButtonUI();

      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        await chrome.storage.local.set({ enabled: settings.enabled });
      }

      if (settings.enabled) {
        scheduleMessageScan(0);
      }
    });

    wrapper.appendChild(button);
    cachedToggleBtn = button;

    const sendButton = findSendButton();
    if (sendButton && sendButton.parentElement) {
      sendButton.parentElement.insertBefore(wrapper, sendButton);
    } else {
      const actionRow = composer.querySelector('div[style*="--x-height"], div[style*="height"]') || 
                        input.parentElement;
      if (actionRow && actionRow.parentElement) {
        actionRow.parentElement.appendChild(wrapper);
      } else {
        composer.appendChild(wrapper);
      }
    }

    updateToggleButtonUI();
  }

  // ==========================================================================
  // 8. Unified Real-Time Observers & Mutation Handling
  // ==========================================================================

  function handleRootMutations(mutations) {
    let shouldScan = false;
    let shouldCheckInput = false;

    for (let i = 0; i < mutations.length; i++) {
      const mutation = mutations[i];

      // 1. Text change in existing message
      if (mutation.type === 'characterData' && mutation.target.parentElement) {
        processMessageElement(mutation.target.parentElement);
        continue;
      }

      if (mutation.type !== 'childList' || mutation.addedNodes.length === 0) {
        continue;
      }

      // 2. New nodes added
      for (let j = 0; j < mutation.addedNodes.length; j++) {
        const node = mutation.addedNodes[j];
        if (node.nodeType !== Node.ELEMENT_NODE) continue;

        if (node.classList && (
          node.classList.contains('ig-translator-message-box') ||
          node.classList.contains('ig-translator-toggle-wrapper') ||
          node.classList.contains('ig-translator-toast')
        )) {
          continue;
        }

        shouldScan = true;

        // Immediately check the newly added subtree for message bubbles
        scanSubtreeForMessages(node);

        if (!cachedInput || !cachedInput.isConnected || !cachedToggleBtn || !cachedToggleBtn.isConnected) {
          shouldCheckInput = true;
        }
      }
    }

    if (shouldCheckInput) {
      injectToggleButton();
    }

    if (shouldScan && settings.enabled && settings.autoTranslateIncoming) {
      scheduleMessageScan(30);
    }
  }

  function setupRootObserver() {
    if (rootObserver) {
      rootObserver.disconnect();
    }

    rootObserver = new MutationObserver(handleRootMutations);

    rootObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['style', 'class']
    });
  }

  // ==========================================================================
  // 9. Bootstrap & SPA Navigation
  // ==========================================================================

  async function init() {
    await loadSettings();
    injectToggleButton();
    scheduleMessageScan(0);
    setupRootObserver();

    // Fast periodic scan (every 300ms) on active DM conversations to guarantee instant live updates
    setInterval(() => {
      if (isInstagramDMPage() && settings.enabled && settings.autoTranslateIncoming) {
        scanDirectMessages();
      }
    }, 300);

    const handleUrlChange = () => {
      const newUrl = window.location.href;
      if (newUrl !== currentUrl) {
        currentUrl = newUrl;
        cachedInput = null;
        cachedToggleBtn = null;

        // Reset tracking so newly loaded conversation messages are scanned
        processedElements = new WeakSet();
        inFlightTranslations.clear();
        document.querySelectorAll('[data-ig-translated]').forEach((el) => {
          delete el.dataset.igTranslated;
        });
        document.querySelectorAll('.ig-translator-message-box').forEach((el) => el.remove());

        if (isInstagramDMPage()) {
          setTimeout(() => {
            injectToggleButton();
            scheduleMessageScan(0);
            scheduleMessageScan(300);
            scheduleMessageScan(800);
          }, 100);
        }
      }
    };

    window.addEventListener('popstate', handleUrlChange);

    const originalPushState = history.pushState;
    if (originalPushState) {
      history.pushState = function () {
        originalPushState.apply(this, arguments);
        handleUrlChange();
      };
    }

    const originalReplaceState = history.replaceState;
    if (originalReplaceState) {
      history.replaceState = function () {
        originalReplaceState.apply(this, arguments);
        handleUrlChange();
      };
    }

    // Expose interactive console debugging helpers
    try {
      window.__IG_TRANSLATOR__ = {
        version: '1.2.7',
        scan: () => {
          logInfo('Manual message scan triggered from console.');
          scanDirectMessages();
        },
        status: () => {
          const main = document.querySelector('[data-pagelet="IGDMessageList"]') || document.querySelector('div[role="main"]') || document.body;
          const totalCandidates = main.querySelectorAll('div[dir="auto"], span[dir="auto"]').length;
          const translatedCount = document.querySelectorAll('.ig-translator-message-box').length;
          console.table({
            'Extension Enabled': settings.enabled,
            'Provider': settings.provider,
            'Auto Translate Incoming': settings.autoTranslateIncoming,
            'Auto Translate Outgoing': settings.autoTranslateOutgoing,
            'Grammar Fix Enabled': settings.grammarFixEnabled,
            'Active Candidates in DOM': totalCandidates,
            'Rendered Translation Boxes': translatedCount,
            'In-Flight Requests': inFlightTranslations.size,
            'Current URL': window.location.href
          });
          return 'Status printed above.';
        },
        translate: async (testText) => {
          logInfo(`Testing manual translation for: "${testText}"`);
          const result = await translateText(testText, 'EN', 'PL');
          logInfo(`Test result: "${result}"`);
          return result;
        }
      };
    } catch (e) {}

    logInfo('Live real-time translator running. Type __IG_TRANSLATOR__.status() in console for diagnostics.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
