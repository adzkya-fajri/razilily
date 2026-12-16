# Project Agent Rules — thewedding01

1. **Auto-Commit Only (Do Not Auto-Push)**:
   - After completing any feature, fix, build, or documentation update in this repository, automatically verify tests (`npm test`), stage changes (`git add -A`), and commit with a clear descriptive message (`git commit`), **without** pushing to GitHub (`git push` is only run when explicitly requested by the user).
   - Never commit `.env`, `.env.cf`, `.dev.vars`, or local SQLite database files (`server/data/*.db*`).

2. **Documentation**:
   - Keep all project documentation inside `docs/` (`docs/README.md` and `docs/ARCHITECTURE.md`) and update it whenever architecture, endpoints, or configuration change.
