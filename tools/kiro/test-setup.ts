import { fc } from "@fast-check/vitest";

/** Fixed seed so property tests are reproducible in hooks and CI. */
export const FAST_CHECK_SEED = 20_261_204;

fc.configureGlobal({ seed: FAST_CHECK_SEED, numRuns: 100 });
