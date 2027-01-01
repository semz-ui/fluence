import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Domain and application tests are plain TS. Convex tests opt into the
    // edge runtime per file with: // @vitest-environment edge-runtime
    environment: "node",
    include: ["tests/**/*.test.ts"],
    passWithNoTests: true,
    server: { deps: { inline: ["convex-test"] } },
    coverage: {
      include: ["convex/domain/**", "convex/application/**"],
    },
  },
});
