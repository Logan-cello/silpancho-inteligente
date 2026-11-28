# Silpanchería El Valle — V2 local MVP

A local restaurant operations prototype for the Hackathon Cochabamba 2026 reference case. V2 adds audited purchase/waste movements, safe cancellation/retry handling, individual credentials, paired AI-comparison records and sensitive local backups. It links order entry, kitchen/bar tickets, transactional inventory, ingredient costs and human-reviewed decision support. Reference/demo data is not real customer data.

## Windows quick start

Requires Python 3.11+ and Node.js 22.12+ (or compatible newer LTS), npm, and internet **only to install dependencies and call Groq**.

```powershell
# From this project folder:
powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
powershell -ExecutionPolicy Bypass -File scripts/start.ps1
```

Setup creates `.venv`, installs dependencies and creates a local ignored `.env` with randomly generated credentials. Startup prints the local password. Open http://127.0.0.1:5173. Bootstrap users: `admin`, `cashier`, `kitchen`, `bar`. Their original generated local-demo password remains valid only if it has not been changed; V2 supports individual accounts and credential rotation. Press Enter in the launcher terminal to stop both servers.

**Local demo only:** servers bind to 127.0.0.1. Do not expose them publicly. Use the V2 Accounts screen to create individual operator credentials and rotate demo passwords. HTTPS, durable rate limiting and deployment hardening are not included. Never put the local password or an API key in Git.

If a port is occupied, stop the prior development server before launching. The startup script does not kill unrelated processes.

### Manual startup (two terminals)

```powershell
.venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
npm --prefix frontend run dev
```

API documentation: http://127.0.0.1:8000/docs. Authorization uses the login endpoint and a Bearer token. API routes require the appropriate role.

## Groq (optional until a fresh key is configured)

The user selected **Groq**, not Grok/xAI. Revoke any key previously posted in chat. Put a **new** key directly in the local `.env`:

```dotenv
GROQ_API_KEY=your-new-key-entered-locally
GROQ_MODEL=openai/gpt-oss-20b
```

Restart the backend after changes. Never use a `VITE_` variable for secrets: frontend variables are public. The app has a deterministic comparison that works locally without Groq. Missing credentials, timeout, malformed output and provider errors must be shown as unavailable, **not as a successful AI recommendation**. Live Groq verification requires the new key, internet and provider access; tests mock the provider rather than charge the account.

Groq receives only the aggregated business context needed for an advisory. It does not receive login credentials and cannot run SQL or change stock/prices. All suggestions require human review and are never automatically applied. References: [Groq compatibility](https://console.groq.com/docs/openai), [structured outputs](https://console.groq.com/docs/structured-outputs).

## Demo

See [docs/demo.md](docs/demo.md). Start from a **new database** to reproduce initial values; existing data persists across restarts. There is deliberately no destructive reset button. For a second independent demo, stop the backend and use a new `DB_PATH` in `.env`; do not delete the old database.

## Checks

```powershell
.venv/Scripts/python.exe -m unittest discover -s backend -v
npm --prefix frontend run build
npm --prefix frontend test -- --run
```

See [docs/architecture.md](docs/architecture.md) for decisions/limits and [docs/ai-disclosure.md](docs/ai-disclosure.md) for the draft AI-use declaration. Final observed verification is recorded in `odd/tasks/silpancheria.md` (V1) and `odd/tasks/silpancheria-v2.md` (V2).

## V2 operations

See [docs/v2.md](docs/v2.md) for purchase/waste units, exactly-once cancellation, retry keys, historical migration limits, human-reviewed paired comparisons, individual credentials and sensitive backup handling. Existing V1 data is preserved. A verified pre-upgrade backup of the default database is kept locally in ignored `backups/v1-before-v2.sqlite3` when that database exists; it is not a public artifact.

## Scope and tools

- Frontend: React, TypeScript, Vite, Tailwind, Lucide, React Router, Axios, TanStack Query, Sonner, i18next; cost/margin chart with Recharts.
- Backend: Python, FastAPI, Pydantic, Uvicorn, HTTPX, python-dotenv, PyJWT, Argon2.
- Persistence: SQLite with WAL, foreign keys, nonnegative-stock constraints and immediate write transactions. The initial tested core uses Python's `sqlite3`; **SQLAlchemy and Alembic are not implemented in this version**. No production schema upgrade claim is made.
- Optional choices not needed in this slice: Zustand, Pandas, NumPy, WebSockets (short polling instead), shadcn/ui (custom accessible components), Figma and Canva. PostgreSQL, cloud deployment and automatic purchasing are future work.
- No GitHub repository, push, deployment, presentation or video has been published automatically. Those deliverables remain separate user-controlled operations.

### Credential and test notes

The password seeds the four demonstration identities only when they are first created. Changing `DEMO_PASSWORD` later does not replace hashes in an existing database. For a fresh demonstration use a new `DB_PATH`; do not assume an environment edit rotated existing credentials.

For browser integration tests, install Chrome locally on Windows, or run `npx playwright install chromium` from `frontend` on other systems. Then run `npm --prefix frontend run test:e2e`. The current test configuration expects the project `.venv` and uses isolated ports 8001/5174 plus a new database in the system temporary directory. It never resets or consumes the user's `backend/data/app.db`.

A GitHub Actions check workflow is provided but has not been run remotely or published. Backend and frontend direct dependency versions/lockfile reflect the local tested installation. The production build currently warns about a roughly 950 KB JavaScript bundle; this is an optimization follow-up, not evidence of a failed build.

## Cash and role operations

See [cash-day guide](docs/cashday.md) for cash/QR accounting, shift ownership, limited station roles, replenishment/incident reports, and separate equipment/uniform/utensil records. Observed verification: backend51/51, frontend16/16, production build and seven browser cases passed across scoped runs. Native review status and known limits are recorded in odd/tasks/cashday.md.
