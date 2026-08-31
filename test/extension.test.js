/**
 * Comprehensive Automated Test Suite for Instagram DM Translator Chrome Extension
 * Tests Free Translation + Universal Vector Flag + Background Proxy + GA4 Analytics + Popup & Stats Tracking
 */

const fs = require('fs');
const path = require('path');

const green = '\x1b[32m';
const red = '\x1b[31m';
const cyan = '\x1b[36m';
const reset = '\x1b[0m';

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`${red}✗ FAILED:${reset} ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  } else {
    passedTests++;
    console.log(`${green}✓ PASSED:${reset} ${message}`);
  }
}

async function runTests() {
  console.log(`${cyan}=== 1. Validating Extension Manifest & File Structure ===${reset}`);
  
  const requiredFiles = [
    'manifest.json',
    'analytics.js',
    'translator.js',
    'background.js',
    'content.js',
    'popup.html',
    'popup.js',
    'options.html',
    'options.js',
    'styles.css',
    'icons/icon16.png',
    'icons/icon48.png',
    'icons/icon128.png'
  ];

  for (const file of requiredFiles) {
    const fullPath = path.resolve(process.cwd(), file);
    assert(fs.existsSync(fullPath), `File ${file} exists`);
  }

  const manifest = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'manifest.json'), 'utf8'));
  assert(manifest.manifest_version === 3, 'Manifest version is 3');
  assert(manifest.permissions.includes('storage'), 'Manifest includes storage permission');
  assert(manifest.permissions.includes('activeTab'), 'Manifest includes activeTab permission');
  assert(manifest.host_permissions.includes('*://*.instagram.com/*'), 'Manifest includes universal Instagram host permission');
  assert(manifest.host_permissions.includes('https://www.google-analytics.com/*'), 'Manifest includes Google Analytics host permission');
  assert(manifest.host_permissions.includes('https://translate.googleapis.com/*'), 'Manifest includes Google Translate host permission');
  assert(manifest.host_permissions.includes('https://api.mymemory.translated.net/*'), 'Manifest includes MyMemory host permission');
  assert(manifest.action && manifest.action.default_popup === 'popup.html', 'Manifest action defines default_popup: popup.html');

  console.log(`\n${cyan}=== 2. Testing Google Analytics 4 (GA4) Module & Integration ===${reset}`);
  const Analytics = require(path.resolve(process.cwd(), 'analytics.js'));
  assert(Analytics.GA_MEASUREMENT_ID === 'G-TH3PC746G9', 'Analytics module configured with correct measurement ID: G-TH3PC746G9');
  assert(typeof Analytics.trackEvent === 'function', 'Analytics exports trackEvent function');
  assert(typeof Analytics.trackPageView === 'function', 'Analytics exports trackPageView function');
  assert(typeof Analytics.getClientId === 'function', 'Analytics exports getClientId function');

  const backgroundJs = fs.readFileSync(path.resolve(process.cwd(), 'background.js'), 'utf8');
  assert(backgroundJs.includes("importScripts('analytics.js'"), 'background.js imports analytics.js');
  assert(backgroundJs.includes('translate_incoming'), 'background.js tracks translate_incoming events');
  assert(backgroundJs.includes('translate_outgoing'), 'background.js tracks translate_outgoing events');
  assert(backgroundJs.includes('extension_install'), 'background.js tracks extension_install events');

  console.log(`\n${cyan}=== 3. Testing Universal Flag Vector SVG & Styles ===${reset}`);
  const contentJsCode = fs.readFileSync(path.resolve(process.cwd(), 'content.js'), 'utf8');
  assert(contentJsCode.includes('ig-translator-flag-svg'), 'content.js renders universal vector SVG flag icon');
  
  const stylesCss = fs.readFileSync(path.resolve(process.cwd(), 'styles.css'), 'utf8');
  assert(stylesCss.includes('.ig-translator-flag-svg'), 'styles.css defines .ig-translator-flag-svg styles');
  assert(stylesCss.includes('width: fit-content;'), 'styles.css sets width: fit-content for message boxes');
  assert(stylesCss.includes('.ig-incoming'), 'styles.css contains .ig-incoming alignment class');
  assert(stylesCss.includes('.ig-outgoing'), 'styles.css contains .ig-outgoing alignment class');

  console.log(`\n${cyan}=== 4. Testing Popup Dark Theme UI & Stats Elements ===${reset}`);
  const popupHtml = fs.readFileSync(path.resolve(process.cwd(), 'popup.html'), 'utf8');
  assert(popupHtml.includes('id="masterToggle"'), 'popup.html contains masterToggle');
  assert(popupHtml.includes('id="statMessages"'), 'popup.html contains statMessages');
  assert(popupHtml.includes('id="statWords"'), 'popup.html contains statWords');
  assert(popupHtml.includes('id="statChars"'), 'popup.html contains statChars');
  assert(popupHtml.includes('id="statTimeSaved"'), 'popup.html contains statTimeSaved');
  assert(popupHtml.includes('id="incomingToggle"'), 'popup.html contains incomingToggle');
  assert(popupHtml.includes('id="outgoingToggle"'), 'popup.html contains outgoingToggle');
  assert(popupHtml.includes('id="resetStatsBtn"'), 'popup.html contains resetStatsBtn');

  const popupJs = fs.readFileSync(path.resolve(process.cwd(), 'popup.js'), 'utf8');
  assert(popupJs.includes('formatTimeSaved'), 'popup.js implements formatTimeSaved calculator');
  assert(popupJs.includes('chrome.storage.onChanged'), 'popup.js listens to live storage changes');

  console.log(`\n${cyan}=== 5. Testing Date/Time, System Notification, Username & UI Exclusions ===${reset}`);
  assert(contentJsCode.includes('function isNonMessageText'), 'content.js contains isNonMessageText function');
  assert(contentJsCode.includes('function isNonChatContainer'), 'content.js contains isNonChatContainer function');
  assert(contentJsCode.includes('function rewriteAndSend'), 'content.js implements rewriteAndSend for outgoing messages');
  assert(contentJsCode.includes('function setInputText'), 'content.js implements Lexical-compatible setInputText');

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

  assert(isNonMessageText('Aug 8, 2026, 4:08\u202FPM') === true, 'Excludes "Aug 8, 2026, 4:08 PM" with narrow non-breaking space');
  assert(isNonMessageText('Aug 8, 2026, 5:36 PM') === true, 'Excludes "Aug 8, 2026, 5:36 PM"');
  assert(isNonMessageText('Thu 10:20\u202FPM') === true, 'Excludes "Thu 10:20 PM"');
  assert(isNonMessageText('8 sierpnia 2026, 17:36') === true, 'Excludes "8 sierpnia 2026, 17:36"');
  assert(isNonMessageText('5:36 PM') === true, 'Excludes "5:36 PM"');
  assert(isNonMessageText('10:20 PM') === true, 'Excludes "10:20 PM"');
  assert(isNonMessageText('1d') === true, 'Excludes duration "1d"');
  assert(isNonMessageText('3w') === true, 'Excludes duration "3w"');
  assert(isNonMessageText('10w') === true, 'Excludes duration "10w"');
  assert(isNonMessageText('Yesterday') === true, 'Excludes "Yesterday"');
  assert(isNonMessageText('Agnieszka Dacka sent 10 photos') === true, 'Excludes "Agnieszka Dacka sent 10 photos"');
  assert(isNonMessageText("Reacted to @Adrian Dacka's story") === true, 'Excludes reaction notification');
  assert(isNonMessageText('IT sent an attachment') === true, 'Excludes attachment notification');
  assert(isNonMessageText('🥰🥰🥰') === true, 'Excludes standalone emojis');

  assert(isNonMessageText('Hello, what are you doing today?') === false, 'Allows valid chat message');
  assert(isNonMessageText('Can you send me the photos from yesterday?') === false, 'Allows sentence mentioning yesterday');
  assert(isNonMessageText('Are you coming to dinner tomorrow at 7 PM?') === false, 'Allows sentence mentioning time');

  console.log(`\n${cyan}=== 6. Testing Free & DeepL Translator Engines & Polish Detection ===${reset}`);
  const Translator = require(path.resolve(process.cwd(), 'translator.js'));

  assert(Translator.isPolish('Cześć, co u Ciebie słychać?') === true, 'isPolish recognizes Polish diacritics');
  assert(Translator.isPolish('co tam u ciebie?') === true, 'isPolish recognizes "co tam u ciebie?"');
  assert(Translator.isPolish('co robisz?') === true, 'isPolish recognizes "co robisz?"');
  assert(Translator.isPolish('co tam u ciebie sluchac?') === true, 'isPolish recognizes "co tam u ciebie sluchac?"');
  assert(Translator.isPolish('Dzień dobry!') === true, 'isPolish recognizes "Dzień dobry!"');
  assert(Translator.isPolish('Fajnieee ci piękne zdjeecia') === true, 'isPolish recognizes "Fajnieee ci piękne zdjeecia"');
  assert(Translator.isPolish('Jestem na lotnisku') === true, 'isPolish recognizes "Jestem na lotnisku"');
  assert(Translator.isPolish('czesc jak sie masz') === true, 'isPolish recognizes colloquial Polish without diacritics');
  assert(Translator.isPolish('napisz do mnie pozniej') === true, 'isPolish recognizes "napisz do mnie pozniej"');
  
  assert(Translator.isPolish('Hello, how are you?') === false, 'isPolish rejects English');
  assert(Translator.isEnglish('Hello, how are you?') === true, 'isEnglish recognizes English sentence');

  // Mis-punctuated / wrongly formatted chat must normalize before translate
  assert(
    Translator.normalizeForTranslation('Ja lubie jezdzic samochodem.Lubie jesc grzyby') ===
      'Ja lubie jezdzic samochodem. Lubie jesc grzyby',
    'normalizeForTranslation inserts space after period before next sentence'
  );
  assert(
    Translator.normalizeForTranslation('Cześć!Jak się masz?Dobrze.') ===
      'Cześć! Jak się masz? Dobrze.',
    'normalizeForTranslation inserts space after ! and ? before next sentence'
  );
  assert(
    Translator.normalizeForTranslation('Dzięki za wiadomość.napisz później') ===
      'Dzięki za wiadomość. napisz później',
    'normalizeForTranslation inserts space before lowercase next sentence'
  );
  assert(
    Translator.normalizeForTranslation('Cześć!jak się masz') === 'Cześć! jak się masz',
    'normalizeForTranslation inserts space after ! before lowercase'
  );
  assert(
    Translator.normalizeForTranslation('Super...Widzimy się jutro') === 'Super... Widzimy się jutro',
    'normalizeForTranslation handles ellipsis glued to next sentence'
  );
  assert(
    Translator.normalizeForTranslation('Ok.dobrze.super') === 'Ok. dobrze. super',
    'normalizeForTranslation splits multiple glued lowercase sentences'
  );
  assert(
    Translator.normalizeForTranslation('Lubie pizza,lubie pasta') === 'Lubie pizza, lubie pasta',
    'normalizeForTranslation inserts space after comma before letter'
  );
  assert(
    Translator.normalizeForTranslation('Jestem na lotnisku .Zaraz napisze') ===
      'Jestem na lotnisku. Zaraz napisze',
    'normalizeForTranslation removes space before punctuation'
  );
  assert(
    Translator.normalizeForTranslation('Price is 3.14 today') === 'Price is 3.14 today',
    'normalizeForTranslation leaves decimals alone'
  );
  assert(
    Translator.normalizeForTranslation('see example.com/page') === 'see example.com/page',
    'normalizeForTranslation leaves lowercase domains alone'
  );
  assert(
    Translator.normalizeForTranslation('www.google.com jest ok.Lubie net') ===
      'www.google.com jest ok. Lubie net',
    'normalizeForTranslation keeps hostnames intact'
  );
  assert(
    Translator.isPolish('Ja lubie jezdzic samochodem.Lubie jesc grzyby') === true,
    'isPolish recognizes undiacritic glued Polish chat'
  );
  assert(
    Translator.isPolish('Lubie pizza,lubie pasta') === true,
    'isPolish recognizes lubie without diacritics'
  );

  Translator.clearTranslationCache();
  
  const outgoingRewrite = await Translator.translate('co tam u ciebie sluchac?', 'PL', 'EN');
  assert(typeof outgoingRewrite === 'string' && outgoingRewrite.length > 0, `Outgoing rewrite PL->EN: "co tam u ciebie sluchac?" → "${outgoingRewrite}"`);

  const gluedPl = 'Ja lubię jeździć samochodem.Lubię jeść grzyby';
  const gluedEn = await Translator.translate(gluedPl, 'PL', 'EN');
  assert(typeof gluedEn === 'string' && gluedEn.length > 0, `Glued-sentence PL->EN returns text: "${gluedEn}"`);
  assert(!/[ąćęłńóśźż]/i.test(gluedEn), `Glued-sentence translation is English-only (no Polish chars): "${gluedEn}"`);
  assert(!/\blubi[eę]\b/i.test(gluedEn), `Glued-sentence translation does not retain Polish word lubie: "${gluedEn}"`);
  assert(!/\bje[sś][cć]\b/i.test(gluedEn), `Glued-sentence translation does not retain Polish word jesc: "${gluedEn}"`);
  const freeEnToPl = await Translator.translateFree('Hello, how are you?', 'EN', 'PL');
  assert(typeof freeEnToPl === 'string' && freeEnToPl.length > 0, `translateFree EN->PL returns: "${freeEnToPl}"`);

  assert(Translator.translationCache.size > 0, 'Translations are stored in cache');

  assert(typeof Translator.fixGrammar === 'function', 'Translator exports fixGrammar');
  assert(Translator.toLanguageToolCode('EN') === 'en-US', 'LanguageTool EN locale mapping');
  assert(Translator.toLanguageToolCode('PL') === 'pl-PL', 'LanguageTool PL locale mapping');
  const grammarFixed = await Translator.fixGrammar('She go to school yesterday.', 'EN');
  assert(typeof grammarFixed === 'string' && grammarFixed.toLowerCase().includes('goes'), 'LanguageTool fixes grammar: ' + grammarFixed);
  console.log('✓ PASSED: Free LanguageTool grammar fix works');

  console.log(`\n${cyan}=== 7. Testing Options UI & Styles ===${reset}`);
  const optionsHtml = fs.readFileSync(path.resolve(process.cwd(), 'options.html'), 'utf8');
  assert(optionsHtml.includes('name="provider"'), 'options.html includes provider radio buttons');
  assert(optionsHtml.includes('id="optFree"'), 'options.html includes free provider option');
  assert(optionsHtml.includes('id="optDeepL"'), 'options.html includes DeepL provider option');
  assert(optionsHtml.includes('id="testKeyBtn"'), 'options.html contains testKeyBtn');
  assert(optionsHtml.includes('grammarFixEnabled'), 'options.html includes grammar fix toggle');

  const popupHtmlGrammar = fs.readFileSync(path.resolve(process.cwd(), 'popup.html'), 'utf8');
  assert(popupHtmlGrammar.includes('grammarToggle'), 'popup.html includes grammar toggle');

  const manifestGrammar = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'manifest.json'), 'utf8'));
  assert(manifestGrammar.host_permissions.some(h => h.includes('api.languagetool.org')), 'Manifest includes LanguageTool host permission');
  console.log(`\n${cyan}=== 8. Testing Advanced Message Detection, Emojis, Replies, Attachments & Reactions ===${reset}`);
  
  // Verify content.js defines modern detection functions
  assert(contentJsCode.includes('function isEmojiImage'), 'content.js defines isEmojiImage function');
  assert(contentJsCode.includes('function extractMessageText'), 'content.js defines extractMessageText function');
  assert(contentJsCode.includes('function findMessageBubbleAnchor'), 'content.js defines findMessageBubbleAnchor function');
  assert(contentJsCode.includes('function createTranslationBox'), 'content.js defines createTranslationBox function');
  assert(contentJsCode.includes('window.__IG_TRANSLATOR__'), 'content.js exposes window.__IG_TRANSLATOR__ interactive debug tool');
  assert(contentJsCode.includes('logDebug'), 'content.js implements structured logDebug');

  // Helper mock DOM node for Node.js unit testing
  class TestNode {
    constructor(nodeType, nodeName, value = '') {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.tagName = nodeName.toUpperCase();
      this.nodeValue = value;
      this.childNodes = [];
      this.parentElement = null;
      this.attributes = new Map();
      this.classList = {
        _classes: new Set(),
        contains: (c) => this.classList._classes.has(c),
        add: (c) => this.classList._classes.add(c),
        remove: (c) => this.classList._classes.delete(c)
      };
      this.dataset = {};
    }
    get children() { return this.childNodes.filter(n => n.nodeType === 1); }
    get firstElementChild() { return this.children[0] || null; }
    get nextSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.childNodes.indexOf(this);
      return idx >= 0 && idx < this.parentElement.childNodes.length - 1 ? this.parentElement.childNodes[idx + 1] : null;
    }
    setAttribute(name, val) {
      this.attributes.set(name, String(val));
      if (name === 'class') this.classList._classes = new Set(String(val).split(/\s+/).filter(Boolean));
    }
    getAttribute(name) { return this.attributes.get(name) || null; }
    hasAttribute(name) { return this.attributes.has(name); }
    appendChild(child) {
      child.parentElement = this;
      this.childNodes.push(child);
      return child;
    }
    matches(selector) {
      const parts = selector.split(',').map(s => s.trim());
      for (const p of parts) {
        if (p.startsWith('.')) {
          if (this.classList.contains(p.slice(1))) return true;
        } else if (p.startsWith('[dir="')) {
          const val = p.match(/\[dir="([^"]+)"\]/)?.[1];
          if (this.getAttribute('dir') === val) return true;
        } else if (p.startsWith('[role="')) {
          const val = p.match(/\[role="([^"]+)"\]/)?.[1];
          if (this.getAttribute('role') === val) return true;
        } else if (p.toLowerCase() === this.nodeName.toLowerCase()) {
          return true;
        }
      }
      return false;
    }
    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches && cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
  }

  function isEmojiImage(img) {
    if (!img || img.tagName !== 'IMG') return false;
    const src = img.getAttribute('src') || '';
    const alt = img.getAttribute('alt') || '';
    if (src.includes('emoji.php') || src.includes('/emoji/') || src.includes('images/emoji')) {
      return true;
    }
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
      if (node.nodeType === 3) {
        text += node.nodeValue;
      } else if (node.nodeType === 1) {
        const el = node;
        if (el.classList && (
          el.classList.contains('ig-translator-message-box') ||
          el.classList.contains('ig-translator-toggle-wrapper') ||
          el.classList.contains('ig-translator-toast')
        )) {
          return;
        }
        if (el.getAttribute('role') === 'button' && (el.getAttribute('aria-label') || '').toLowerCase().includes('reaction')) {
          return;
        }
        if (el.tagName === 'IMG') {
          if (isEmojiImage(el)) {
            const alt = el.getAttribute('alt');
            if (alt) text += alt;
          }
          return;
        }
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

  function findMessageBubbleAnchor(textElement) {
    if (!textElement) return null;
    let anchor = textElement;
    let parent = anchor.parentElement;

    while (parent && (typeof document === 'undefined' || parent !== document.body)) {
      const role = parent.getAttribute('role');
      if (role === 'presentation' || role === 'row' || role === 'listitem' || role === 'gridcell' || role === 'none') {
        break;
      }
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

  // 1. Test user's exact HTML message snippet
  const userRoot = new TestNode(1, 'div');
  userRoot.setAttribute('role', 'none');
  const userDiv1 = new TestNode(1, 'div');
  userDiv1.setAttribute('class', 'html-div xdj266r x14z9mp xat24cr x1lziwak xexx8yu xyri2b x18d9i69 x1c1uobl x6ikm8r x10wlt62');
  userRoot.appendChild(userDiv1);

  const userPres = new TestNode(1, 'div');
  userPres.setAttribute('role', 'presentation');
  userPres.setAttribute('class', 'html-div xdj266r x14z9mp xat24cr x1lziwak x13sv91t x6ikm8r x10wlt62 xerhiuh x1pn3fxy x10zy8in xm9bcq3 x1n2onr6 x1vjfegm x1k4qllp x1mzt3pk x88qbow x1jm4cbz x114wg8e xrrpcnn x14rx4xb x13fuv20 x18b5jzi x1q0q8m5 x1t7ytsu x19livfd x1h2krnu x3p3xfz xet2kk3 x181yy14 x1lu5o8o x1ou5ly4 xofb2d2 xjwep3j');
  userDiv1.appendChild(userPres);

  const userSpan = new TestNode(1, 'span');
  userSpan.setAttribute('class', 'x193iq5w xeuugli x13faqbe x1vvkbs x1xmvt09 x1lliihq x1s928wv xhkezso x1gmr53x x1cpjm7i x1fgarty x1943h6x xudqn12 x3x7a5m x6prxxf xvq8zen xo1l8bm xzsf02u');
  userSpan.setAttribute('dir', 'auto');
  userPres.appendChild(userSpan);

  const userInnerDiv = new TestNode(1, 'div');
  userInnerDiv.setAttribute('dir', 'auto');
  userInnerDiv.setAttribute('class', 'html-div xexx8yu xyri2b x18d9i69 x1c1uobl x1gslohp x14z9mp x12nagc x1lziwak x1yc453h x126k92a x18lvrbx');
  userSpan.appendChild(userInnerDiv);

  userInnerDiv.appendChild(new TestNode(3, '#text', 'Hello (((((Darling)))))\n\nSuch a difficult day for you and your family today '));
  const addEmoji = (parent, alt, src) => {
    const sp = new TestNode(1, 'span');
    sp.setAttribute('class', 'html-span xexx8yu xyri2b x18d9i69 x1c1uobl x1hl2dhg x16tdsg8 x1vvkbs x3nfvp2 x1j61x8r x1fcty0u xdj266r xat24cr xm2jcoa x1mpyi22 xxymvpz xlup9mm x1kky2od');
    const im = new TestNode(1, 'img');
    im.setAttribute('alt', alt);
    im.setAttribute('src', src);
    im.setAttribute('width', '16');
    im.setAttribute('height', '16');
    sp.appendChild(im);
    parent.appendChild(sp);
  };

  addEmoji(userInnerDiv, '😢', 'https://static.cdninstagram.com/images/emoji.php/v9/te/1/16/1f622.png');
  addEmoji(userInnerDiv, '😥', 'https://static.cdninstagram.com/images/emoji.php/v9/t91/1/16/1f625.png');
  addEmoji(userInnerDiv, '😢', 'https://static.cdninstagram.com/images/emoji.php/v9/te/1/16/1f622.png');
  userInnerDiv.appendChild(new TestNode(3, '#text', ' I wish I could be there to give you a big hug, hold your hand, and sit with you in the garden where Pumpek liked to sit '));
  addEmoji(userInnerDiv, '🌹', 'https://static.cdninstagram.com/images/emoji.php/v9/t71/1/16/1f339.png');
  addEmoji(userInnerDiv, '🌹', 'https://static.cdninstagram.com/images/emoji.php/v9/t71/1/16/1f339.png');
  addEmoji(userInnerDiv, '🌹', 'https://static.cdninstagram.com/images/emoji.php/v9/t71/1/16/1f339.png');

  const userText = extractMessageText(userInnerDiv);
  assert(userText.includes('Hello (((((Darling)))))'), 'User message text contains "Hello (((((Darling)))))"');
  assert(userText.includes('😢😥😢'), 'User message text preserves crying emojis');
  assert(userText.includes('🌹🌹🌹'), 'User message text preserves rose emojis');
  assert(userText.includes('garden where Pumpek liked to sit'), 'User message text preserves full body');

  const userAnchor = findMessageBubbleAnchor(userInnerDiv);
  assert(userAnchor && userAnchor.anchorElement === userSpan, 'findMessageBubbleAnchor resolves outermost text wrapper span');
  assert(userAnchor && userAnchor.parentElement === userPres, 'findMessageBubbleAnchor resolves presentation bubble container');

  // 2. Test Reply Message Structure
  const replyBubble = new TestNode(1, 'div');
  replyBubble.setAttribute('role', 'presentation');
  const quoteBlock = new TestNode(1, 'div');
  quoteBlock.setAttribute('aria-label', 'Replying to @sarah');
  const quoteText = new TestNode(1, 'span');
  quoteText.setAttribute('dir', 'auto');
  quoteText.appendChild(new TestNode(3, '#text', 'Replying to @sarah'));
  quoteBlock.appendChild(quoteText);
  replyBubble.appendChild(quoteBlock);

  const replyMsg = new TestNode(1, 'div');
  replyMsg.setAttribute('dir', 'auto');
  replyMsg.appendChild(new TestNode(3, '#text', 'I will be there in 10 minutes'));
  replyBubble.appendChild(replyMsg);

  assert(extractMessageText(quoteText) === 'Replying to @sarah', 'extracts reply header text');
  assert(isNonMessageText(extractMessageText(quoteText)) === true, 'isNonMessageText filters out "Replying to @sarah"');
  assert(extractMessageText(replyMsg) === 'I will be there in 10 minutes', 'extracts reply body text');
  assert(isNonMessageText(extractMessageText(replyMsg)) === false, 'isNonMessageText allows reply body');
  assert(findMessageBubbleAnchor(replyMsg).parentElement === replyBubble, 'reply message anchors to presentation bubble');

  // 3. Test Attachment with Caption
  const attachBubble = new TestNode(1, 'div');
  attachBubble.setAttribute('role', 'presentation');
  const mediaDiv = new TestNode(1, 'div');
  const mediaImg = new TestNode(1, 'img');
  mediaImg.setAttribute('src', 'https://scontent.cdninstagram.com/photo.jpg');
  mediaImg.setAttribute('alt', 'Photo by user on August 20, 2026. May be an image of nature.');
  mediaImg.setAttribute('width', '400');
  mediaImg.setAttribute('height', '400');
  mediaDiv.appendChild(mediaImg);
  attachBubble.appendChild(mediaDiv);

  const captionDiv = new TestNode(1, 'div');
  captionDiv.setAttribute('dir', 'auto');
  captionDiv.appendChild(new TestNode(3, '#text', 'Look at this beautiful sunset from yesterday!'));
  attachBubble.appendChild(captionDiv);

  assert(isEmojiImage(mediaImg) === false, 'isEmojiImage rejects photo attachments');
  assert(extractMessageText(captionDiv) === 'Look at this beautiful sunset from yesterday!', 'extracts attachment caption cleanly');
  assert(findMessageBubbleAnchor(captionDiv).parentElement === attachBubble, 'caption anchors to attachment bubble');

  // 4. Test Message with Reaction Pill
  const reactBubble = new TestNode(1, 'div');
  reactBubble.setAttribute('role', 'presentation');
  const reactMsg = new TestNode(1, 'div');
  reactMsg.setAttribute('dir', 'auto');
  reactMsg.appendChild(new TestNode(3, '#text', 'Happy birthday and have a wonderful celebration! 🎉'));
  reactBubble.appendChild(reactMsg);

  const reactPill = new TestNode(1, 'div');
  reactPill.setAttribute('role', 'button');
  reactPill.setAttribute('aria-label', 'Reactions');
  reactPill.appendChild(new TestNode(3, '#text', '❤️ 2'));
  reactBubble.appendChild(reactPill);

  assert(extractMessageText(reactMsg).includes('Happy birthday and have a wonderful celebration! 🎉'), 'extracts message with reaction');
  assert(isNonMessageText(extractMessageText(reactPill)) === true, 'isNonMessageText skips reaction pill "❤️ 2"');

  console.log(`\n${cyan}=== 9. Testing Statistical N-Gram Language Detection (Keyword-Free & Robust) ===${reset}`);
  assert(typeof Translator.scoreLanguage === 'function', 'Translator exports scoreLanguage');
  assert(Translator.isPolish('zrob to prosze jutro rano') === true, 'isPolish recognizes undiacritized Polish sentence');
  assert(Translator.isPolish('bede za chwile czekam na ciebie') === true, 'isPolish recognizes undiacritized "bede za chwile..."');
  assert(Translator.isPolish('jestes juz w centrum miasta?') === true, 'isPolish recognizes undiacritized "jestes juz w centrum..."');
  assert(Translator.isEnglish('Hey darling, such a difficult day for you') === true, 'isEnglish recognizes English sentence');
  assert(Translator.isEnglish('I wish I could be there with you in the garden') === true, 'isEnglish recognizes emotional English sentence');
  assert(Translator.isEnglish('Where are we meeting for lunch today?') === true, 'isEnglish recognizes English question');
  assert(Translator.isEnglish('Please send the documents as soon as possible') === true, 'isEnglish recognizes English request');

  console.log(`\n${green}✓ All ${passedTests}/${totalTests} tests passed successfully!${reset}`);
}

runTests().catch((err) => {
  console.error(`${red}Test suite failed:${reset}`, err);
  process.exit(1);
});
