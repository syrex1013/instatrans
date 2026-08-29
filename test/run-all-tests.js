/**
 * Master Test Runner for Instagram DM Translator Extension
 * Executes Unit Tests, Boundary Checks, Live Free Engines, Long Text & Stress Suites.
 */

const { spawnSync } = require('child_process');
const path = require('path');

const cyan = '\x1b[36m';
const green = '\x1b[32m';
const red = '\x1b[31m';
const reset = '\x1b[0m';

console.log(`${cyan}======================================================${reset}`);
console.log(`${cyan}   INSTAGRAM DM TRANSLATOR - MASTER TEST SUITE        ${reset}`);
console.log(`${cyan}======================================================${reset}\n`);

const testFiles = [
  'test/extension.test.js',
  'test/long-text.test.js'
];

let allPassed = true;

for (const file of testFiles) {
  console.log(`${cyan}>>> Running ${file}...${reset}`);
  const result = spawnSync('node', [path.resolve(process.cwd(), file)], {
    stdio: 'inherit',
    encoding: 'utf8'
  });

  if (result.status !== 0) {
    allPassed = false;
    console.error(`${red}✗ Test file ${file} failed with exit code ${result.status}${reset}\n`);
  } else {
    console.log(`${green}✓ Test file ${file} passed successfully.${reset}\n`);
  }
}

if (allPassed) {
  console.log(`${green}======================================================${reset}`);
  console.log(`${green}   ALL TEST SUITES PASSED CLEANLY (100% SUCCESS)      ${reset}`);
  console.log(`${green}======================================================${reset}`);
  process.exit(0);
} else {
  console.error(`${red}======================================================${reset}`);
  console.error(`${red}   SOME TESTS FAILED - REVIEW LOGS ABOVE              ${reset}`);
  console.error(`${red}======================================================${reset}`);
  process.exit(1);
}
