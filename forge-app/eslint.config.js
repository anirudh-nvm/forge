// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    // React Native renders <Text> children verbatim; this rule only matters for HTML.
    rules: {
      "react/no-unescaped-entities": "off",
    },
  },
]);
