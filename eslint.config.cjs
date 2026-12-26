// Run from the repository root with `npx eslint@10.17.0 .`
// Keep lint independent of packaging. No rewrite or formatting rules.
// Every file of the main process, found by itself so that a new one is never forgotten
const fs = require('node:fs');
const MAIN = require('./package.json').build.files.filter((f) => /^[\w-]+\.js$/.test(f) && !/preload/.test(f) && /\brequire\(/.test(fs.readFileSync(__dirname + '/' + f, 'utf8')) && !/typeof (module|require)/.test(fs.readFileSync(__dirname + '/' + f, 'utf8')));
module.exports = [
  { ignores: ['dist/**', 'out/**', 'coverage/**', 'vendor/**', '**/*.min.js'] },
  {
    files: ['**/*.js', '**/*.cjs'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'script' },
    rules: {
      'no-const-assign': 'error',
      'no-dupe-args': 'error',
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-func-assign': 'error',
      'no-unreachable': 'error',
      'no-unsafe-finally': 'error',
      'valid-typeof': 'error'
    }
  },
  {
    files: ['test/**/*.js', 'tools/**/*.js', '**/*.cjs', ...MAIN, 'preload.js'],
    languageOptions: { sourceType: 'commonjs' }
  },
  {
    // A name that is used but no longer exists only fails when that line runs, so catch it here
    files: MAIN,
    languageOptions: { globals: Object.fromEntries(['process', 'Buffer', '__dirname', '__filename', 'crypto', 'TextDecoder', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'URL', 'URLSearchParams', 'fetch', 'Response', 'ReadableStream', 'AbortController', 'AbortSignal', 'structuredClone'].map((name) => [name, 'readonly'])) },
    rules: { 'no-undef': 'error' }
  }
];
