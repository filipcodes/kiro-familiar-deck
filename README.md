# Kiro Familiar Deck

Kiro Familiar Deck is a Stream Deck extension that shows each Kiro agent session as an animated familiar on the keys and lets the user answer permission requests from the deck. It is a solo project built for Kiroween 2026 (Costume Contest category).

## Develop

Requires the Node version in `.nvmrc` and pnpm (version pinned in `package.json`).

```sh
pnpm install          # also installs the pre-commit hook
pnpm typecheck
pnpm lint
pnpm format:check     # pnpm format to fix
pnpm test
pnpm check:boundary
```

## Kiro setup

- `.kiro/steering/`: project decisions, engineering rules and component notes.
- `.kiro/specs/`: requirements, designs and task lists.
- `.kiro/hooks/`: workspace hooks, each running a script from `tools/kiro/`.
- `.kiro/agents/`: custom agents (architect, reviewer, judge, web-perf, release).
- `.kiro/skills/`: skills for recurring tasks.
- [docs/kiro/crew.md](docs/kiro/crew.md): Kiro Crew recipes for this repo.
- [tools/kiro/drafts/README.md](tools/kiro/drafts/README.md): files you paste by hand into paths Kiro cannot write.

## License

MIT. See [LICENSE](LICENSE).
