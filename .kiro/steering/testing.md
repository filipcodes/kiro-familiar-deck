---
inclusion: fileMatch
fileMatchPattern: ["packages/*/**/*.test.ts", "packages/*/**/*.test.tsx", "tools/kiro/**/*.test.ts"]
---

# Testing

Engineering rules are in `engineering.md`, `engineering-web.md` and `engineering-plugin.md`. This file does not repeat them. Toolchain details are in `tech.md`.

- Run Vitest as `vitest --run`. Never use watch mode in scripts, hooks or workflows.
- Property tests use `@fast-check/vitest` and `fast-check`.
- The Vitest setup file calls `fc.configureGlobal` with the fixed seed `20_261_204` (`numRuns: 100`), as in `tools/kiro/test-setup.ts`.
- Every `packages/*` package with tests uses the same Vitest, `@fast-check/vitest` and fixed-seed setup as `tools/kiro`.
- Each such package has its own Vitest setup file with the same seed and `fc.configureGlobal` call. It never imports `tools/kiro/test-setup.ts` (Requirement 1.1, `product-boundary.md`).
- Tests sit next to their sources as `*.test.ts` or `*.test.tsx`.
