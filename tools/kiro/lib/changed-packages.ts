/** Top-level directory that holds one Product_Code package per subdirectory. */
const PACKAGES_DIR = "packages";

/** Segment values that never name a package directory. */
const NOT_A_NAME: ReadonlySet<string> = new Set(["", ".", ".."]);

/** The `packages/<name>` directory holding `changedPath`, or `null` when the path is in no package. */
function packageOf(changedPath: string): string | null {
  const [top, name, ...rest] = changedPath.split("/");
  if (top !== PACKAGES_DIR || name === undefined || NOT_A_NAME.has(name)) {
    return null;
  }
  return rest.join("/") === "" ? null : `${PACKAGES_DIR}/${name}`;
}

/** Sorted `packages/<name>` directories containing at least one of the repo-relative `paths`. */
export function changedPackages(paths: Iterable<string>): ReadonlySet<string> {
  const found = new Set<string>();
  for (const changedPath of paths) {
    const dir = packageOf(changedPath);
    if (dir !== null) {
      found.add(dir);
    }
  }
  return new Set([...found].toSorted(byCodeUnit));
}

/** Locale-independent order, so the result is the same on every machine. */
function byCodeUnit(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}
