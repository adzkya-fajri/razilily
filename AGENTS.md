# Project Agent Rules — thewedding01

1. **Auto-Commit Only During Working Hours (08:00–17:00 WIB) — Do Not Auto-Push**:
   - After completing any feature, fix, build, or documentation update in this repository, automatically verify tests (`npm test`).
   - Only run auto-commit (`git add -A` + `git commit` with a clear descriptive message) when the local time is within working hours (**08:00–17:00 WIB / UTC+7**). Outside working hours (before 08:00 or after 17:00 WIB), leave changes uncommitted unless the user explicitly requests a commit.
   - **Never** auto-push to GitHub (`git push` is only run when explicitly requested by the user).
   - Never commit `.env`, `.env.cf`, `.dev.vars`, or local SQLite database files (`server/data/*.db*`).

2. **Documentation**:
   - Keep all project documentation inside `docs/` (`docs/README.md` and `docs/ARCHITECTURE.md`) and update it whenever architecture, endpoints, or configuration change.
