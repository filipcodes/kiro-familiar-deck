import { fc } from "@fast-check/vitest";

/** Same fixed seed as the dev tooling (testing.md), so property tests are reproducible. */
export const FAST_CHECK_SEED = 20_261_204;

fc.configureGlobal({ seed: FAST_CHECK_SEED, numRuns: 100 });
