import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import cssInjectedByJsPlugin from "vite-plugin-css-injected-by-js";
import tsconfigPaths from "vite-tsconfig-paths";
import { stringify } from "yaml";

const config = require("./src/plugin.config");

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    tsconfigPaths(),
    cssInjectedByJsPlugin(),
    vue(),
    {
      name: "omarchy-cider-manifest",
      async buildStart() {
        console.log("Building plugin...");
        this.emitFile({
          fileName: "plugin.yml",
          type: "asset",
          source: stringify(config.default),
        });
      },
    } satisfies Plugin,
  ],
  build: {
    outDir: `dist/`,
    minify: "esbuild",
    lib: {
      entry: "src/main.ts",
      fileName: "plugin",
      formats: ["es"],
    },
    target: ["es2020", "chrome108"],
  },
  server: {
    port: 3058,
    host: "127.0.0.1",
    cors: true,
  },
  define: {
    "process.env": JSON.stringify({
      cider: "2",
    }),
  },
});
