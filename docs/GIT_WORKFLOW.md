# Git Workflow

## Branching

Use short, task-focused branches.

Recommended naming:

```text
task/<short-task-name>
feature/<short-feature-name>
fix/<short-bug-name>
docs/<short-doc-name>
```

Examples:

```text
task/professional-repo-docs
feature/scoring-audit-log
fix/locked-sprint-recalculation
docs/scoring-framework
```

## Commit Style

Use concise, imperative commit messages.

Good examples:

```text
Redesign dashboard shell
Add scoring engine tests
Document sprint lock behavior
Fix locked sprint recalculation
```

Prefer one coherent change per commit. Avoid mixing unrelated formatting, documentation, and behavior changes unless the task is explicitly a repo polish pass.

## Pull Request Expectations

Every PR should include:

- What changed.
- Why it changed.
- How it was verified.
- Screenshots for UI changes.
- Any known limitations or follow-up work.

Use the PR template in `.github/pull_request_template.md`.

## Review Checklist

Reviewers should check:

- Scoring rules remain deterministic.
- Business documentation matches behavior.
- UI remains usable in light and dark mode.
- New scoring behavior has tests.
- No unrelated generated files are committed.
- The app checks, Worker tests and isolated browser tests pass.

## Local Quality Gate

Run this before handing off a branch:

```bash
npm run check
node --test worker/*.test.mjs
npm run test:e2e
```

The first command runs app unit tests and builds production assets. The remaining commands verify Worker routes and storage, then browser workflows. See [Contributing](../CONTRIBUTING.md) for setup. The production preview can reach the live Worker, so use the isolated test server for browser checks.

## Files Not To Commit

The `.gitignore` excludes:

- `node_modules/`
- `dist/`
- `.e2e/` reports, downloads, logs and traces
- `.env` and `.env.*` files
- local logs
- local assistant/tooling metadata
- OS-generated files

Keep secrets, usage exports and employee reports out of Git. See [Security](../SECURITY.md) for data handling and the [Worker rollout guide](../worker/README.md) for shared releases.
