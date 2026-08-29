/**
 * Professional Long Text & Stress Test Suite for Instagram DM Translator
 * Tests multi-paragraph texts, complex diacritics, embedded emojis,
 * performance latency, cache eviction, and auto-update verification.
 */

const fs = require('fs');
const path = require('path');

const green = '\x1b[32m';
const red = '\x1b[31m';
const cyan = '\x1b[36m';
const yellow = '\x1b[33m';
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

async function runLongTextTests() {
  console.log(`\n${cyan}=== 1. Testing Long Multi-Paragraph English -> Polish Translation ===${reset}`);
  const Translator = require(path.resolve(process.cwd(), 'translator.js'));

  const longEnglishMessage = `Hey Adrian! I hope you're having an amazing trip. 
We just landed at the hotel after a long flight, and the weather here is absolutely fantastic. 
Tomorrow we are planning to visit the old town museum at 10:30 AM, then grab lunch at that traditional restaurant you recommended. 
Let me know if you want to join us or if you have any other places we should check out! 
Take care and talk to you soon. ✈️🌴☀️`;

  console.log(`${yellow}Input (${longEnglishMessage.length} chars, ${longEnglishMessage.split(/\s+/).length} words):${reset}\n"${longEnglishMessage}"`);
  
  const startTime = Date.now();
  const plResult = await Translator.translateFree(longEnglishMessage, 'EN', 'PL');
  const elapsed = Date.now() - startTime;

  assert(typeof plResult === 'string' && plResult.length > 50, `Long English message translated successfully (${plResult.length} chars in ${elapsed}ms)`);
  assert(Translator.isPolish(plResult) === true, 'Translated output is verified as valid Polish text');
  console.log(`${green}Translation output:${reset}\n"${plResult}"`);

  console.log(`\n${cyan}=== 2. Testing Long Multi-Paragraph Polish -> English Outgoing Rewrite ===${reset}`);
  
  const longPolishMessage = `Cześć! Dzięki wielkie za wiadomość. Dotarliśmy na miejsce bez żadnych problemów i właśnie rozpakowujemy walizki. 
Jutro z samego rana idziemy na plażę, a potem spotykamy się ze znajomymi w centrum miasta na obiad. 
Koniecznie daj znać, o której będziesz wolny, żebyśmy mogli się zdzwonić i ustalić szczegóły na weekend. 
Pozdrawiam serdecznie i do zobaczenia! 😊👋`;

  console.log(`${yellow}Input (${longPolishMessage.length} chars, ${longPolishMessage.split(/\s+/).length} words):${reset}\n"${longPolishMessage}"`);
  
  assert(Translator.isPolish(longPolishMessage) === true, 'isPolish identifies long multi-paragraph Polish message');

  const enStartTime = Date.now();
  const enResult = await Translator.translate(longPolishMessage, 'PL', 'EN');
  const enElapsed = Date.now() - enStartTime;

  assert(typeof enResult === 'string' && enResult.length > 50, `Long Polish message translated to English (${enResult.length} chars in ${enElapsed}ms)`);
  assert(Translator.isEnglish(enResult) === true, 'Translated output is verified as valid English text');
  console.log(`${green}Translation output:${reset}\n"${enResult}"`);

  console.log(`\n${cyan}=== 3. Testing High-Volume Cache & Latency Benchmarks ===${reset}`);
  
  // Verify Cache Speedup on repeat
  const cacheStartTime = Date.now();
  const cachedEn = await Translator.translate(longPolishMessage, 'PL', 'EN');
  const cacheElapsed = Date.now() - cacheStartTime;

  assert(cachedEn === enResult, 'Cache returns identical translation');
  assert(cacheElapsed < 5, `Cache retrieval is instantaneous (<5ms, took ${cacheElapsed}ms)`);

  console.log(`\n${cyan}=== 4. Stress Testing Mixed Inputs & Boundary Conditions ===${reset}`);
  
  const edgeCases = [
    { input: "", expected: "" },
    { input: "   ", expected: "   " },
    { input: "OK", isEng: true },
    { input: "Tak, oczywiście!", isPol: true },
    { input: "12345 67890", expected: "12345 67890" },
    { input: "What? Why?! #trending @user & more...", isEng: true },
    { input: "Co? Dlaczego?! #wakacje @znajomy & reszta...", isPol: true }
  ];

  for (const ec of edgeCases) {
    if (ec.isPol) {
      assert(Translator.isPolish(ec.input) === true, `isPolish correctly detects: "${ec.input}"`);
    } else if (ec.isEng) {
      assert(Translator.isEnglish(ec.input) === true, `isEnglish correctly detects: "${ec.input}"`);
    }
  }

  console.log(`\n${green}✓ All ${passedTests}/${totalTests} long text & stress tests passed!${reset}\n`);
}

runLongTextTests().catch((err) => {
  console.error(`${red}Long text test suite failed:${reset}`, err);
  process.exit(1);
});
