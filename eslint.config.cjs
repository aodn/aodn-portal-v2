const js = require("@eslint/js");
const { globalIgnores } = require("eslint/config");
const tseslint = require("@typescript-eslint/eslint-plugin");
const tsParser = require("@typescript-eslint/parser");
const react = require("eslint-plugin-react");
const reactHooks = require("eslint-plugin-react-hooks");
const importPlugin = require("eslint-plugin-import");
const jsxA11y = require("eslint-plugin-jsx-a11y");
const prettier = require("eslint-plugin-prettier");
const prettierConfig = require("eslint-config-prettier");

const restrictedDayjsPaths = [
  {
    name: "dayjs",
    message:
      'Import dayjs from "@/utils/DayjsUtils" instead, so the shared plugins are always applied.',
    allowTypeImports: true,
  },
];

const restrictedDayjsPatterns = [
  {
    group: ["dayjs/plugin/*"],
    message: "Import dayjs plugins only inside src/utils/DayjsUtils.ts.",
  },
];

const restrictedReduxHookPaths = [
  {
    name: "react-redux",
    importNames: ["useDispatch", "useSelector"],
    message:
      'Use useAppDispatch / useAppSelector from "@/app/store/hooks" instead of bare react-redux hooks.',
  },
];

module.exports = [
  globalIgnores([
    "dist/**",
    "coverage/**",
    "html-reports/**",
    "**/.venv/",
    "playwright/pages/js_scripts/**",
  ]),

  js.configs.recommended,

  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
        ecmaVersion: 2021,
        sourceType: "module",
      },
      globals: {
        browser: true,
        es2021: true,
        node: true,
      },
    },

    plugins: {
      react,
      "react-hooks": reactHooks,
      import: importPlugin,
      "jsx-a11y": jsxA11y,
      "@typescript-eslint": tseslint,
      prettier,
    },

    settings: {
      react: { version: "detect" },
      "import/resolver": {
        typescript: true,
        node: {
          paths: ["src"],
          extensions: [".js", ".jsx", ".ts", ".tsx"],
        },
        alias: {
          map: [["@", "./src"]],
        },
      },
    },

    rules: {
      ...react.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.configs.recommended.rules,
      ...tseslint.configs.recommended.rules,
      ...prettierConfig.rules,

      // Off: the previous mitigation wrapped effect setState in startTransition,
      // which nested badly with React Router v7's default transition wrapping.
      // Prefer sync prop→state updates in effects; leave transitions to the router.
      "react-hooks/set-state-in-effect": "off",

      "react/react-in-jsx-scope": "off",
      "no-unused-vars": "off", // replaced by the TS version below
      "@typescript-eslint/no-empty-interface": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-expressions": "off",
      "@typescript-eslint/no-empty-object-type": "off",
      "no-undef": "off", // tsc already checks this

      // console.log is debug noise; real problems should use warn/error.
      // Kept at "warn" (not "error") so it doesn't block dev.
      // Lint-staged and `yarn lint` both run with --max-warnings 0
      // so it's still enforced at commit time and in CI.
      "no-console": ["warn", { allow: ["warn", "error"] }],

      quotes: ["error", "double", { avoidEscape: true }],

      // dayjs() is host-local; app dates must use the configured timezone.
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.name='dayjs']",
          message:
            "Do not call dayjs(). Use dayjs.tz(...) or toAppDayjs() (dayjs.utc(...) only for protocol UTC).",
        },
      ],

      // Enforce the configured Day.js wrapper and typed Redux hooks.
      "no-restricted-imports": "off", // replaced by the TS version below
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [...restrictedDayjsPaths, ...restrictedReduxHookPaths],
          patterns: restrictedDayjsPatterns,
        },
      ],

      "import/extensions": [
        "error",
        "never",
        {
          js: "never",
          jsx: "never",
          ts: "never",
          tsx: "never",
          json: "always",
        },
      ],
    },
  },

  // seo/ and lighthouse/ = CLI scripts, console output is their UI
  {
    files: ["src/seo/**", "src/lighthouse/**"],
    rules: {
      "no-console": "off",
    },
  },

  // tests and mocks don't ship to users
  {
    files: [
      "**/__test__/**",
      "**/__mocks__/**",
      "**/*.test.{ts,tsx}",
      "src/setupTests.ts",
    ],
    rules: {
      "no-console": "off",
    },
  },

  // The wrapper itself is the one place that must import the real dayjs.
  {
    files: ["src/utils/DayjsUtils.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        { paths: restrictedReduxHookPaths },
      ],
    },
  },

  // The typed hook wrapper is the one place that imports bare react-redux hooks.
  {
    files: ["src/app/store/hooks.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: restrictedDayjsPaths,
          patterns: restrictedDayjsPatterns,
        },
      ],
    },
  },

  // Its test exercises the bare dayjs() parsing API the wrapper re-exports.
  {
    files: ["src/utils/__test__/DayjsUtils.test.ts"],
    rules: {
      "no-restricted-syntax": "off",
    },
  },
];
