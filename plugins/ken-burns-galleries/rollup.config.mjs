import esbuild from "rollup-plugin-esbuild";
import fs from "node:fs";

const ID = "ken-burns-galleries";

/** Copies the plugin manifest (.yml) and stylesheet next to the bundled JS. */
const emitPluginFiles = () => ({
  name: "emit-plugin-files",
  generateBundle() {
    for (const file of [`${ID}.yml`, `${ID}.css`]) {
      this.emitFile({
        type: "asset",
        fileName: file,
        source: fs.readFileSync(`src/${file}`),
      });
    }
  },
});

export default {
  input: "src/index.tsx",
  output: {
    dir: "dist",
    entryFileNames: `${ID}.js`,
    format: "iife",
  },
  plugins: [
    esbuild({
      target: "es2020",
      jsx: "transform",
      jsxFactory: "h",
      jsxFragment: "Fragment",
    }),
    emitPluginFiles(),
  ],
};
