const KIRO_SEGMENT = /(?:^|[\\/])\.kiro[\\/]/;

function quoted(files) {
  return files.map((file) => JSON.stringify(file)).join(" ");
}

// lint-staged passes absolute paths; files under .kiro/ are never rewritten.
function outsideKiro(command) {
  return (files) => {
    const kept = files.filter((file) => !KIRO_SEGMENT.test(file));
    return kept.length === 0 ? [] : [`${command} ${quoted(kept)}`];
  };
}

const prettier = outsideKiro("prettier --write --ignore-unknown");
const eslint = outsideKiro("eslint --fix --max-warnings 0 --no-warn-ignored");

export default {
  "*.{ts,mts,cts,js,mjs,cjs}": [prettier, eslint],
  "*.{json,md,yml,yaml}": prettier,
};
