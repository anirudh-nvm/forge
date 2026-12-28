import { transformAsync } from "@babel/core";
import { defineConfig, type Plugin } from "vitest/config";
import { fileURLToPath } from "node:url";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * The app is built with the React Compiler, which redraws a line only when
 * what it was given changes. Run without it, the tests miss a screen that
 * stays on this morning's greeting all day.
 */
const reactCompiler: Plugin = {
  name: "react-compiler",
  enforce: "pre",
  async transform(code, id) {
    const file = id.split("?")[0];
    if (file !== here("./App.tsx") && !file.startsWith(here("./src/"))) return;
    const compiled = await transformAsync(code, {
      filename: file,
      babelrc: false,
      configFile: false,
      sourceMaps: true,
      parserOpts: { plugins: file.endsWith("x") ? ["typescript", "jsx"] : ["typescript"] },
      plugins: [["babel-plugin-react-compiler", { target: "19" }]],
    });
    return compiled && { code: compiled.code!, map: compiled.map };
  },
};

export default defineConfig({
  plugins: [reactCompiler],
  resolve: {
    alias: { "@": here("./src") },
  },
  test: {
    environment: "node",
    globals: false,
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
