// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import { importX } from 'eslint-plugin-import-x';
import tseslint, { configs as tsConfigs } from 'typescript-eslint';

/** Folder boundaries: each zone lists folders it MUST NOT import from. */
const zones = [
  // Computer player: search on top of the engine, runs in a worker thread
  { target: './src/bot', from: ['./src/!(bot|game|types|utils)/**', './client/**'] },
  // Pure game engine: shared with the browser, no IO
  { target: './src/game', from: ['./src/!(game|types|utils)/**', './client/**'] },
  // types may reference game constants (Letter etc.) for type-only imports
  { target: './src/types', from: ['./src/!(types|generated|game)/**', './client/**'] },
  { target: './src/utils', from: ['./src/!(utils|types)/**', './client/**'] },
  { target: './src/views', from: ['./src/!(views|types|utils|game)/**', './client/**'] },
  {
    target: './src/api',
    from: ['./src/container/**', './src/generated/**', './src/pages/**', './client/**'],
  },
  {
    target: './src/pages',
    from: ['./src/container/**', './src/generated/**', './src/api/**', './client/**'],
  },
  { target: './src/services', from: ['./src/api/**', './src/pages/**', './client/**'] },
  // The client shares the pure engine and HTML templates with the server
  { target: './client', from: ['./src/!(game|types|utils|views)/**'] },
];

export default tseslint.config(
  {
    ignores: [
      'node_modules/',
      'src/generated/',
      'public/',
      'data/',
      'test-results/',
      'playwright-report/',
      '.playwright-mcp/',
    ],
  },
  js.configs.recommended,
  ...tsConfigs.recommendedTypeChecked,
  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    settings: {
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          noWarnOnMultipleProjects: true,
          project: ['tsconfig.json', 'client/tsconfig.json'],
        }),
      ],
    },
    rules: {
      'no-console': 'warn',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message:
            'Enums are forbidden. Use: const KINDS = [...] as const; type Kind = (typeof KINDS)[number];',
        },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { ignoreRestSiblings: true, argsIgnorePattern: '^_' },
      ],
      // With noUncheckedIndexedAccess, `!` is the explicit escape hatch for indexes known to exist
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/require-await': 'off',
      'import-x/no-restricted-paths': ['error', { zones }],
      'import-x/no-extraneous-dependencies': [
        'error',
        { devDependencies: ['tests/**', 'scripts/**', 'client/**', '*.config.ts', '*.config.js'] },
      ],
    },
  },
  {
    // CLI scripts talk to the terminal
    files: ['scripts/**'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['tests/**'],
    rules: { '@typescript-eslint/no-floating-promises': 'off' },
  },
  {
    files: ['eslint.config.js'],
    ...tsConfigs.disableTypeChecked,
  },
  prettier
);
