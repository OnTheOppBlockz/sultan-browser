// Run from the repository root with `npx eslint@10.17.0 .`
// Keep lint independent of packaging. No rewrite or formatting rules.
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
    files: ['test/**/*.js', 'tools/**/*.js', '**/*.cjs', 'main.js', 'preload.js'],
    languageOptions: { sourceType: 'commonjs' }
  }
];
