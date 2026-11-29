import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Convex functions are tested with convex-test inside the edge runtime,
    // per the guidelines in convex/_generated/ai/guidelines.md.
    environment: "edge-runtime",
    include: ["convex/**/*.test.ts"],
    // The first test in each file lazily loads the whole Convex module graph,
    // which can exceed the 5s default on slow or busy machines.
    testTimeout: 30_000,
  },
});
