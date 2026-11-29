import type { AST, Rule, SourceCode } from "eslint";

interface LocatedComment {
  readonly type: "Line" | "Block";
  readonly loc: AST.SourceLocation;
}

/** Every comment with its location; ESLint always sets `loc` on comments it parsed. */
function locatedComments(sourceCode: SourceCode): LocatedComment[] {
  return sourceCode.getAllComments().flatMap((comment) => {
    const { loc, type } = comment;
    return loc === undefined || loc === null ? [] : [{ type, loc }];
  });
}

/** True when nothing but whitespace precedes the comment on its first line. */
function startsItsLine(sourceCode: SourceCode, comment: LocatedComment): boolean {
  const { line, column } = comment.loc.start;
  const lineText = sourceCode.lines[line - 1] ?? "";
  return lineText.slice(0, column).trim() === "";
}

/** The comment on each line that holds only a line comment, keyed by line number. */
function commentOnlyLines(sourceCode: SourceCode): Map<number, LocatedComment> {
  const byLine = new Map<number, LocatedComment>();
  for (const comment of locatedComments(sourceCode)) {
    if (comment.type === "Line" && startsItsLine(sourceCode, comment)) {
      byLine.set(comment.loc.start.line, comment);
    }
  }
  return byLine;
}

/** Comment_Rule: every comment is at most one line, also inside object literals. */
export const oneLineComments: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: { description: "Require every comment to fit on one line." },
    schema: [],
    messages: {
      multiLineBlock: "Comments must be one line. Shorten this block comment to a single line.",
      consecutiveLineComments:
        "Comments must be one line. Merge this line comment with the comment on the line above.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program() {
        for (const comment of locatedComments(sourceCode)) {
          if (comment.type === "Block" && comment.loc.start.line !== comment.loc.end.line) {
            context.report({ loc: comment.loc, messageId: "multiLineBlock" });
          }
        }
        const lines = commentOnlyLines(sourceCode);
        for (const [line, comment] of lines) {
          if (lines.has(line - 1)) {
            context.report({ loc: comment.loc, messageId: "consecutiveLineComments" });
          }
        }
      },
    };
  },
};
