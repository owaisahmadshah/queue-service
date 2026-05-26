import { defineConfig } from "vitest/config"
import path from "path"

export default defineConfig({
  test: {
    setupFiles: ["./src/tests/setup.ts"],
  },
  resolve: {
    alias: {
      "../db/pool.js": path.resolve("./src/tests/__mocks__/pool.ts"),
      "../../db/pool.js": path.resolve("./src/tests/__mocks__/pool.ts"),
    },
  },
})
