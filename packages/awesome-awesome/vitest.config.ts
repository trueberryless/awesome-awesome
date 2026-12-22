import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      include: ["src/libs/**"],
      thresholds: { branches: 90, functions: 90, lines: 90, statements: 90 },
    },
    include: ["tests/unit/**/*.test.ts"],
  },
});
