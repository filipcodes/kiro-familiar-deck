import { describe, expect, it } from "vitest";
import { changedPackages } from "./changed-packages.ts";

describe("changedPackages", () => {
  it("returns an empty set when no path is inside a package", () => {
    expect(changedPackages([])).toEqual(new Set());
    expect(
      changedPackages(["README.md", "tools/kiro/lib/git.ts", ".kiro/steering/tech.md"]),
    ).toEqual(new Set());
  });

  it("maps files to their package directory once, sorted", () => {
    const result = changedPackages([
      "packages/plugin/src/a.ts",
      "packages/bridge/package.json",
      "packages/plugin/src/deep/b.ts",
    ]);
    expect([...result]).toEqual(["packages/bridge", "packages/plugin"]);
  });

  it("counts both sides of a rename", () => {
    const result = changedPackages(["packages/website/src/new.ts", "packages/art-engine/old.ts"]);
    expect([...result]).toEqual(["packages/art-engine", "packages/website"]);
  });

  it("ignores paths that name no file inside a package", () => {
    const paths = [
      "packages/loose-file.ts",
      "packages/plugin",
      "packages/plugin/",
      "packages//a.ts",
      "packages/../tools/x.ts",
      "packages/./x.ts",
      "packagesX/plugin/a.ts",
      "src/packages/plugin/a.ts",
    ];
    expect(changedPackages(paths)).toEqual(new Set());
  });

  it("keeps spaces and dots that belong to the package name", () => {
    expect([...changedPackages(["packages/my pkg/a.ts", "packages/.hidden/b.ts"])]).toEqual([
      "packages/.hidden",
      "packages/my pkg",
    ]);
  });
});
