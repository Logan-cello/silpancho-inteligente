# Architecture and boundaries

```mermaid
flowchart LR
    User[Cashier / Kitchen / Bar / Administrator] --> UI[React + TypeScript]
    UI -->|Bearer token, local REST| API[FastAPI + Pydantic + RBAC]
    API --> Domain[Deterministic order and recipe rules]
    Domain -->|BEGIN IMMEDIATE, ACID| DB[(SQLite WAL)]
    API --> Advisor[Aggregated context, schema validation]
    Advisor -->|HTTPS, server-side key| Groq[Groq API]
    Groq --> Review[Human-reviewed advisory]
    Review -. no automatic write .-> User
```

## Decisions

- Inventory and recipe costs are deterministic, not model-generated. Orders snapshot sale prices and reserve stock at acceptance, rather than deducting it again at each station status update.
- A single local SQLite database is appropriate for the MVP. Immediate transactions serialize writers, rollback partial work and prevent overselling. This is not a distributed multi-store database.
- Polling refreshes station views; no claim of WebSocket transport.
- Login and API role checks protect operations; UI visibility is not the authorization boundary. Session tokens are stored in sessionStorage in this local prototype, not a production-hardened cookie flow. Avoid untrusted scripts/extensions.
- The local launcher creates random secrets, never a committed shared default. The four accounts are demonstration identities; no personal records are required.
- Provider failures are not hidden behind fabricated AI results. Rule-based results are separately labeled. Review acknowledges reading a suggestion, never applies a price or purchase automatically.

## Reference data caveat

The reference PDF has a rounded Trancapecho base cost of Bs 9.55, while its exact listed quantities and unit prices total Bs 9.545. After the beef increase the exact total is Bs 10.425, displayed as Bs 10.43 with decimal half-up rounding. Do not alter recipe quantities to hide this half-cent difference. Similarly, distinguish rounded display margins from exact arithmetic. Takeaway packaging adds one INS-13 per **dish**, not per drink.

## Limitations before production

Use individual credentials, HTTPS, external secrets storage, durable/distributed rate limiting, managed backups, migration tooling, monitoring, security review and appropriate deployment controls. SQLite costs use demo-scale arithmetic and are not a certified accounting ledger. Audit coverage and tests are MVP evidence, not a compliance certification. No irreversible data reset or auto-executed model action is exposed.
