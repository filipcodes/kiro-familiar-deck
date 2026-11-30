import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["**/node_modules/**", "dist/**", "src/fixtures/**"],
    setupFiles: ["./test-setup.ts"],
    watch: false,
  },
});
