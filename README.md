# Silpanchería El Valle

**Role-based restaurant operations: orders, kitchen and bar, inventory, cash reconciliation, and human-reviewed AI support.**

Built around the Cochabamba hackathon restaurant reference case, El Valle connects the front counter with preparation stations and administration. The current version is a **local MVP**, not a production payment processor or certified accounting system.

![El Valle restaurant presentation](frontend/src/assets/images/hero-el-valle.jpg)

[Quick start](#quick-start-windows) · [Roles](#roles-and-permissions) · [Cash workflow](#cash-and-payments) · [Configuration](#configuration) · [Tests](#testing) · [Documentation](#documentation)

## What the application does

- **Orders:** menu, table/takeaway selection, cash or QR payment recording, price snapshots, and safe order retries.
- **Kitchen and bar:** separate preparation tickets with pending → preparing → ready transitions.
- **Cash:** opening float, collections by method, traced movements, counted closing cash, differences, and immutable closed-session reports.
- **Inventory:** recipe-based reservations, purchase/waste movements, stock thresholds, costs, and controlled cancellation.
- **Staff reports:** station-scoped replenishment requests and waste/damage incidents for administrator review.
- **Operational assets:** equipment, uniforms, and utensils with custody movements and maintenance logs.
- **Statistics:** daily recorded activity using Bolivia's UTC−4 day boundaries; cashiers see their own activity, administrators see all.
- **Decision support:** deterministic cost analysis and optional Groq recommendations, paired comparison history, and human assessment.
- **Administration:** individual accounts, role enforcement, password rotation, audit records, and sensitive SQLite backups.
- **Interface:** Spanish/English, responsive layouts, compact workspace tabs, and accessible form dialogs.

## Roles and permissions

Permissions are enforced by the **API**, not only by navigation visibility. Each operator should have an individual account.

| Role | Operational scope | Restricted actions |
| --- | --- | --- |
| Administrator | All orders, sessions, inventory, costs, reports, users, assets, maintenance, and explicit refunds | Cannot silently rewrite closed cash reports or bypass stock constraints |
| Cashier | Own orders, own cash sessions, opening/closing, cash income, and own daily statistics | No other cashier's records, inventory edits, costs/margins, cash expenses/withdrawals, or refunds |
| Kitchen | Kitchen tickets, kitchen replenishment requests, and kitchen incidents | No cash reports, payment metadata, costs/margins, user management, or direct stock edits |
| Bar | Bar tickets, bar replenishment requests, and bar incidents | Same financial and administrative restrictions as kitchen |

Public menu prices remain visible where needed. Ingredient costs and product margins are administrator-only.

## Quick start — Windows

### Requirements

- Python **3.11+** available as `python`.
- Node.js **22.12+**, or a compatible newer LTS release, with npm.
- PowerShell.
- Internet access for dependency installation and optional live Groq requests.

Windows is the documented launcher path. Other operating systems require adapting environment and startup commands.

### 1. Install dependencies — first run

Open PowerShell in the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```

The setup script:

1. Creates `.venv` if needed.
2. Installs the pinned Python dependencies and frontend lockfile dependencies.
3. Creates an ignored `.env` with random local credentials **only if the file does not already exist**.

It does not replace an existing `.env`.

### 2. Start the application

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

| Service | Local address |
| --- | --- |
| Application | [http://127.0.0.1:5173](http://127.0.0.1:5173) |
| Interactive API documentation | [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) |
| Backend health check | [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health) |

Keep the launcher terminal open. **Press Enter in that terminal to stop both servers.** Do not start a second copy on the same ports.

### 3. Sign in and prepare the first shift

The bootstrap usernames are `admin`, `cashier`, `kitchen`, and `bar`. The launcher displays the generated **initial** local password; it is valid only if the account's password has not subsequently changed.

1. Sign in as administrator and create individual staff accounts in Accounts.
2. Rotate the bootstrap credentials before sharing access.
3. Open a cash session under the operator who will run the counter.
4. Record the physical opening float, then enter paid orders.
5. Open a separate browser profile or private window for each station when demonstrating multiple roles.

> Editing `DEMO_PASSWORD` does **not** rotate passwords already stored in an existing database. Use the account/password operations instead.

### Manual startup — two terminals

Backend, from the repository root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Frontend, in another terminal:

```powershell
npm --prefix frontend run dev
```

## Core operating rules

### Cash and payments

There is **one globally active cash session**, with an owner. Administrators supervise all sessions; a cashier operates and views only their own.

New orders entered through the UI record the **full amount in one method**, cash or QR, and require an accessible open session. A QR selection is the operator's confirmation that payment was received externally: the application does not verify a bank transfer or generate a banking QR.

```text
Expected physical cash
  = opening float
  + cash collections
  + other cash income
  - cash expenses
  - cash withdrawals
  - cash refunds

Closing difference = counted physical cash - expected physical cash
Recorded QR net   = QR collections - QR refunds
```

Example: opening **Bs 200**, cash collections **Bs 28**, and an expense **Bs 20** produce expected cash **Bs 208**. A separate QR collection of **Bs 8** is not added to the physical drawer. Counting **Bs 207** produces a **Bs 1 shortage**.

- Opening float is not sales revenue.
- Monetary journals use integer **centavos**.
- Expenses, withdrawals, and full refunds require an administrator.
- Closing preserves a report that later activity cannot silently rewrite.
- A refund recorded in a later session affects that session, not the original closed report.
- Recorded QR net is **not the actual bank balance** and may be negative in a refund-only session.
- Legacy API orders without a payment method remain explicitly **unrecorded**; historical cash is not invented.

### Orders, stock, cancellation, and refunds

- Order acceptance reserves exact recipe quantities in the same transaction as the recorded payment, when supplied.
- Takeaway packaging is reserved per **dish**, not per beverage.
- Preparation status changes do not deduct ingredients again.
- Safe retries replay the original actor-scoped order instead of charging/reserving twice.
- Cancellation is limited to eligible, entirely pending orders with recorded reservation snapshots.
- **Cancellation returns eligible stock; it does not refund money.** An administrator records a refund separately.
- Refunding money never restores inventory.
- Legacy orders without reservation snapshots cannot be safely cancelled through this operation.

### Requests and incidents

Kitchen and bar staff can submit quantities, reasons, and priorities for their own station. The administrator handles the requests and records resolutions.

- Fulfilling a replenishment request records coordination, **not inventory receipt**. Receive the actual purchase separately in Inventory.
- Reporting an incident does not immediately change stock.
- Administrator approval may explicitly deduct an **unreserved raw-ingredient loss**.
- Order-linked/prepared-food incidents must not deduct ingredients already reserved by the order.
- Incident resolution and any approved stock effect commit atomically, once.

### Equipment, uniforms, and utensils

Operational assets use a separate whole-unit ledger: receive, issue, return, and write-off. Issues and returns identify the holder; counts cannot become negative. Maintenance is a dated log and does not automatically spend money or modify ingredient inventory.

## Configuration

The backend loads the root `.env`. Process environment variables take precedence. Use [.env.example](.env.example) as the variable reference; do not overwrite an existing working configuration.

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Server-side token-signing secret; setup generates a random value |
| `DEMO_PASSWORD` | Seeds bootstrap accounts when they are first created |
| `DB_PATH` | SQLite file; default `backend/data/app.db` |
| `GROQ_API_KEY` | Optional server-side Groq credential |
| `GROQ_MODEL` | Configured model; project default `openai/gpt-oss-20b` |

Restart the backend after changing configuration. Never commit `.env`, tokens, passwords, database files, or backups. Never put a secret in a `VITE_*` variable: browser environment values are public.

### Optional Groq integration

The implemented provider is **Groq**, not Grok/xAI. Put a fresh valid key directly into the ignored local `.env`:

```dotenv
GROQ_API_KEY=replace_with_a_fresh_key_locally
GROQ_MODEL=openai/gpt-oss-20b
```

Model access depends on the provider account and configured model availability. No key is included in this repository.

Without usable credentials, deterministic analysis still works. Missing keys, provider failures, timeouts, and malformed responses are shown as **unavailable**, not fabricated successful AI advice.

Groq receives bounded aggregated business context. It cannot execute SQL, change prices or stock, or place purchases. Paired evaluations record a traditional baseline and model outcome against the same snapshot; administrator reviews are human assessments, not measured model accuracy or guaranteed savings.

**Live Groq access has not been claimed as verified by the automated checks.** Tests use unavailable-provider paths or explicit mocks.

## Technology and architecture

| Layer | Implemented technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| UI and data | Lucide React, React Router, Recharts, Axios, TanStack Query, Sonner, i18next |
| Backend | Python, FastAPI, Pydantic, Uvicorn, HTTPX, python-dotenv |
| Authentication | JWT, Argon2 password hashing, server-side RBAC, token-version revocation |
| Persistence | SQLite, WAL, foreign keys, constraints, explicit transactions through Python `sqlite3` |
| Quality | unittest, Vitest, Playwright, TypeScript checks, Prettier, GitHub Actions workflow |

```mermaid
flowchart LR
    Staff[Administrator / Cashier / Kitchen / Bar] --> UI[React interface]
    UI -->|REST + bearer token| API[FastAPI + validation + role checks]
    API --> Rules[Orders / Cash / Inventory / Reports]
    Rules -->|Atomic transactions| DB[(SQLite WAL)]
    API --> Advisor[Bounded context + response validation]
    Advisor --> Groq[Optional Groq API]
    Groq --> Review[Human-reviewed advice]
```

SQLAlchemy, Alembic, WebSockets, Zustand, Pandas, and NumPy are **not implemented or required in this slice**. Station updates use polling. Custom UI components are used rather than claiming a shadcn/ui installation. PostgreSQL and production deployment remain future work.

## Repository structure

```text
backend/                 API, business rules, persistence, and regression tests
  api.py                 Authentication, core routes, and application wiring
  core.py                Orders, recipes, inventory, and transaction boundaries
  cash_*.py              Cash sessions, payment journals, and refunds
  operations_*.py        Assets, incidents, and daily summaries
  replenishment_*.py     Station requests and administrator resolutions
  v2_*.py                Accounts, comparison evidence, and V2 operations
frontend/
  src/                   Role workspaces, translations, components, and styles
  e2e/                   Isolated browser integration and window-layout tests
scripts/                 Windows setup and lifecycle helpers
docs/                    Architecture, operating guides, and demo notes
odd/tasks/               Implementation evidence and known limitations
.github/workflows/       Automated check definition
.env.example             Configuration reference without credentials
requirements.txt         Pinned backend dependencies
```

## Testing

Run from the repository root after setup:

```powershell
# Backend regression suite
.\.venv\Scripts\python.exe -m unittest discover -s backend -v

# Frontend unit tests
npm --prefix frontend test -- --run

# TypeScript + production frontend build
npm --prefix frontend run build

# Formatting checks
npm --prefix frontend run format:check

# Browser integration tests
npm --prefix frontend run test:e2e
```

On Windows, the browser configuration uses installed Google Chrome when available. If it is unavailable, install Playwright Chromium from the frontend directory:

```powershell
Set-Location frontend
npx playwright install chromium
Set-Location ..
```

Browser tests use ports **8001/5174**, dummy test credentials, and fresh SQLite databases in the operating-system temporary directory. They do not reset or consume the restaurant's normal database. Authentication limits remain enabled; a test helper respects `Retry-After` when applicable.

### Recorded local verification

- Backend: **51 tests passed**, including the original V1/V2 regression cases.
- Frontend: **16 tests passed**.
- TypeScript/Vite production build: passed; a large JavaScript chunk warning remains an optimization follow-up.
- Seven operational browser cases passed across scoped runs; this is **not** a claim that the entire suite passed together in one run.
- A separate desktop/mobile form-window test passed, including close button, Escape, focus return, and viewport fit.
- Independent verification covered money arithmetic, role isolation, rejected-operation state preservation, concurrent outflows, and immutable historical reports.

A GitHub Actions workflow is included, but a local passing run is not evidence that remote CI or a deployment has run. Review evidence for the earlier V2 does not automatically cover newer changes; see the task records for candidate-specific status.

## Data, backups, and safety

- Existing SQLite data persists across restarts. Additive initialization is not a destructive reset.
- Opening inventory movements represent the current balance once, not invented historical purchases.
- Administrator backups contain business data, audit records, and password hashes. Store them privately and never commit or upload them to an AI provider.
- There is no automatic destructive restore endpoint. Restore requires a separately authorized offline procedure.
- To reproduce the initial reference demo, use a **new database path** after stopping the backend. Do not delete the working database.
- Purchase/waste inventory movements do not yet have the same retry protection as paid orders, cash movements, and asset movements. After an ambiguous connection failure, inspect history before resubmitting an inventory movement.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Launcher asks for setup | Run `scripts/setup.ps1`; `.env`, `.venv`, and frontend dependencies must exist |
| Port 5173 or 8000 is occupied | Stop the previous instance; do not terminate unrelated applications blindly |
| UI loads but API calls fail | Confirm the backend health endpoint; Vite proxies `/api` to port 8000 by default |
| Paid order cannot be submitted | Open an accessible cash session, select a method, and confirm the full payment |
| Cashier cannot see the active turn | It may belong to another operator; only the owner or administrator may manage it |
| Password still old after `.env` edit | Existing password hashes are unchanged; rotate the account password through Accounts |
| Too many login attempts | Respect the waiting period; do not disable the authentication limit |
| Groq unavailable | Check server-side configuration, restart the backend, and verify provider access without exposing the key |
| Styles look unchanged | Reload the browser with `Ctrl + F5` |

## Deployment boundaries

**This application is intended for controlled local demonstrations.** Servers bind to loopback through the launcher. An ngrok tunnel exposes the application publicly; it is not production hardening, and no public tunnel is started automatically.

Before broader use, address HTTPS and trusted deployment, secret management, durable rate limiting, monitoring, managed backups, migration tooling, access review, and operational recovery. The current session-storage token approach is a local prototype choice, not a production-hardened cookie flow.

Not included: bank reconciliation, automatic QR verification, payment processing, partial/split/credit payments, fiscal invoicing, certified accounting, automatic purchasing, or multi-branch distributed operations.

## Documentation

- [Cash, roles, incidents, and assets](docs/cashday.md)
- [V2 operating rules and sensitive backups](docs/v2.md)
- [Architecture and boundaries](docs/architecture.md)
- [Reference demo walkthrough](docs/demo.md)
- [Draft AI-use disclosure](docs/ai-disclosure.md)
- [Cash-day implementation evidence](odd/tasks/cashday.md)
- [V2 implementation evidence](odd/tasks/silpancheria-v2.md)

## License

No license file is currently included. The project owners should choose and add an appropriate license before representing the repository as open source or authorizing redistribution.
