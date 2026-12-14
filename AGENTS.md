# Project Agent Rules — thewedding01

1. **Auto-Commit & Push to GitHub**:
   - After completing any feature, fix, build, or documentation update in this repository, automatically verify tests (`npm test`), stage changes (`git add -A`), commit with a clear descriptive message, and push to `origin main` (`git push origin main`).
   - Never commit `.env`, `.env.cf`, `.dev.vars`, or local SQLite database files (`server/data/*.db*`).

2. **Documentation**:
   - Keep all project documentation inside `docs/` (`docs/README.md` and `docs/ARCHITECTURE.md`) and update it whenever architecture, endpoints, or configuration change.
