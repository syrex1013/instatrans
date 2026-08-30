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

    const withoutEmojis = trimmed.replace(/[\p{Emoji}\p{Symbol}\p{Punctuation}\s]/gu, '');
    if (withoutEmojis.length === 0) return true;

    const norm = trimmed.replace(/[\s\u202F\u00A0]+/g, ' ');

    if (/^\d{1,2}:\d{2}(\s?[AP]M)?$/i.test(norm)) return true;
    if (/^\d+\s*(s|m|h|d|w|mo|y|min|sec|godz|dni|tyg|rok|lata|lat|temu)(\s*[·•].*)?$/i.test(norm)) return true;
    if (/^(yesterday|today|dzisiaj|wczoraj|just now|teraz)(,\s*\d{1,2}:\d{2}(\s?[AP]M)?)?$/i.test(norm)) return true;
    if (/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Pon|Wt|Śr|Czw|Pt|Sob|Niedz|Poniedziałek|Wtorek|Środa|Czwartek|Piątek|Sobota|Niedziela)[,.]?\s*\d{1,2}:\d{2}(\s?[AP]M)?$/i.test(norm)) return true;

    if (/(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Sty|Lut|Mar|Kwi|Maj|Cze|Lip|Sie|Wrz|Paź|Lis|Gru|stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia)/i.test(norm) &&
        (/\b\d{1,2}\b/.test(norm) || /\b\d{4}\b/.test(norm)) &&
        (norm.length < 45 && !/[.!?].+\w+/i.test(norm))) {
      return true;
    }

    if (/\b(sent\s+(\d+\s+)?(photos?|videos?|attachments?|audio)|sent\s+an\s+attachment|reacted\s+(to|\S+\s+to)|liked\s+a\s+message|shared\s+a\s+(post|story|reel)|started\s+a\s+(video|voice|audio)\s+call|missed\s+(video|audio|voice)?\s*call|przesłał[a-z]*\s+(\d+\s+)?(zdjęć|zdjęcie|film|załącznik)|wysłał[a-z]*\s+(\d+\s+)?(zdjęć|zdjęcie|film|załącznik)|zareagował[a-z]*\s+na)\b/i.test(norm)) {
      return true;
    }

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

  console.log(`\n${green}✓ All ${passedTests}/${totalTests} tests passed successfully!${reset}`);
}

runTests().catch((err) => {
  console.error(`${red}Test suite failed:${reset}`, err);
  process.exit(1);
});
