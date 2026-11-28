# Silpanchería El Valle — MVP
Branch: feature/silpancheria-v1. Delivery: single-pr (local MVP; no publishing authorized). Runners: unittest, Vitest, Playwright.

## Specs
- S1: "primera version" using React, TypeScript, Vite, Tailwind CSS, Python, FastAPI, SQLite and Grok API.
- S2: "Grok tendrá acceso únicamente al contexto empresarial necesario para generar recomendaciones. No ejecutará directamente operaciones sobre la base de datos."
- S3: "Implementaremos transacciones ACID, claves primarias y foráneas, restricciones, índices, control de concurrencia y prevención de inventario negativo."
- S4: Official demonstration: three orders, kitchen/bar routing, 440 g beef and 500 g oranges remaining, cost impact, human-reviewed AI recommendation compared to traditional rule.
- S5: "ya empezemos con lo que dices" — AI focus: analysis of ingredient price increases and price or purchasing recommendations.

## Tasks
- T1 S3-S4 inline verified locally, commit be598ee: transactional order and inventory foundation, test official case.
- T2 S1,S4 delegated verified locally, commit be598ee: FastAPI and responsive operational interface.
- T3 S2,S4-S5 delegated verified locally, commit be598ee: Grok integration, deterministic comparison and human review.
- T4 S1-S5 inline verified locally, commit be598ee: documentation, security, internationalization and end-to-end verification.

## Log
- L1: User requested a first version using the stack specified in chat and the three supplied PDF files.
- L2: "ya empezemos con lo que dices"
- Workspace initially empty and not a Git repository. Engram session is not registered; mirror pending. Work-unit commits require repository initialization and write access to Git metadata.

- T1 code and three unittest checks implemented; independent verifier found no blockers and observed concurrent and rollback probes. Commit pending; T1 not closed. Initial RED: missing core module; GREEN: 3/3 tests pass. Remaining T2-T4 not started.

## Implementation contract — authorized continuation
- L3: "ya acaba de hacer la version 1"
- L4: "ya hace la primera version ahora"
- L5: "ya te doy la autorizacion" — user authorizes available subagent models.
- Provider correction: Groq replaces Grok. Never persist or reuse the previously exposed credential.
- Route T2/T3: delegated direct, parallel independent backend and frontend units with disjoint edit surfaces. Parent owns integration, launch scripts and documentation. Independent high-risk verification follows.
- Missing project skill registry: continue with explicit task contracts. Engram context returned unknown_project; mirror remains pending, no fallback scope search.
- Forecast: about 1200 authored lines, single local MVP delivery requested by user; no publishing, push or PR authorized.
- Local MVP scope: authenticated role-based orders and stations, inventory/cost dashboard, manual price update, ES/EN UI, deterministic comparison, Groq advisory validated and human-reviewed, local launcher and automated tests. Optional ERP features and enterprise deployment are out of scope. No claim of live Groq verification without a fresh configured credential.

### Shared API contract
- POST /api/auth/login {username,password} -> {access_token,token_type,user:{username,role}}. Roles admin,cashier,kitchen,bar. All other business endpoints use Bearer token.
- GET /api/products -> [{id,name,area,price,cost,margin}]. Area Cocina or Barra.
- GET /api/inventory -> [{id,name,unit,stock,minimum,cost,low}] (admin).
- GET /api/orders -> [{id,order_id,product_id,name,location,quantity,price,area,status,created_at}], one item per line; states pending,preparing,ready.
- POST /api/orders {location,items:{product_id:quantity}} -> {id,total}. cashier/admin; location Mesa N or Para llevar. No resetting or destructive demo endpoint.
- PATCH /api/orders/lines/{id} {status} -> {id,status}. kitchen/bar limited to own area; admin allowed.
- PATCH /api/inventory/{id}/cost {cost} -> {id,cost}. Unit price in Bs/g, Bs/ml or Bs/unit; admin only.
- GET /api/dashboard -> {sales,orders,low_stock,items_sold} (admin).
- GET /api/recommendation/baseline -> {source:'rules',summary,actions:[string],products:[{id,name,price,cost,margin,suggested_price}],requires_review:true} (admin).
- POST /api/recommendation/groq {language:'es'|'en'} -> {source:'groq',summary,actions:[string],requires_review:true}; 503 unavailable if key/provider fails, never fake AI success. No auto-application.
- GET /api/health public -> {status:'ok'}.
- Errors use HTTP status + {detail:string}; 422 validation may return FastAPI list. Frontend must handle both.

### Final implementation evidence
- Source implementation is one coherent local-MVP work unit, covering T1-T4. It naturally exceeds the 400-line planning heuristic because this is a new full-stack app with security, two-language UI, styling, tests and launch tooling; no arbitrary line cap or code minification is used. No PR is being opened; the delivery remains a single local MVP and publication is deferred to the user.
- Baseline: 00252a5 (empty repository initialization). No historical source commits existed before this session; do not represent this as an earlier continuous development history.
- RED/GREEN: missing core/API modules initially; baseline EN test failed on Spanish output then passed after optional language parameter. Mobile E2E failed on hidden accessible link names; fixed explicit labels and kept sign-out visible, then both browser tests passed.
- Final backend suite: 19/19 PASS. Frontend unit: 5/5 PASS. TypeScript/Vite production build: PASS; ~920 KB chunk size warning remains an optimization advisory. Playwright: 2/2 PASS, isolated temp DB and ports8001/5174, official orders and ES/EN/mobile state. PowerShell launcher: started and stopped local servers successfully; both scripts parsed with zero syntax errors. Prettier check: PASS after normalization.
- Independent verifier (fresh OS-temp source copy): original backend17/17 PASS; full logical database hash unchanged on rejected commands; concurrent public orders7accepted/13conflicts; concurrent identical status200/409; JWT roles resolved from DB; AI command-like strings inert with secrets excluded. No blockers. Frontend rerun in verifier sandbox unavailable before execution due esbuild ancestor-read restrictions; parent elevated frontend and browser checks are separate observed proof. Additional probes committed as backend regression tests (19 final cases).
- Live Groq remains unverified without a NEW locally configured key. Groq failures/malformed output tested via mocks; no previous exposed key is stored or reused. No deployment, GitHub push, video or presentation published. SQLAlchemy/Alembic and optional tools explicitly deferred in README; SQLite core is actual implementation.
- Engram save/mirror still unavailable: runtime host session not registered. No invented session identity and no cross-project fallback.
- Native risk assessment: high (local setup/CI shell execution). Independent verification completed with no blockers. The subsequent negotiated read-only review preflight refused before authority creation because Git review authority ownership differs between the sandbox user and elevated user. mutation_outcome=not_started; authority_applicability=not_evaluated. No review approval/receipt claimed, no ownership/ACL changes, no global trust setting changes, no defect report, and no further lifecycle mutations attempted. Native review remains unavailable until the local ownership/session context is corrected by the user or administrator.

- Work-unit commit: be598ee (T1-T4 implementation and regression tests). Native preflight unavailable; no receipt/approval claimed. Follow-up only removes trailing blank lines and records delivery evidence.
- Needs your decision: configure a NEW Groq key locally for live provider validation; resolve trusted local Git review ownership/session context before native review can run. Until then this is a verified local MVP, not a fully reviewed production deployment.
