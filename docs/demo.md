# Three-minute demonstration

Use a fresh database path and keep the original for comparison. Do not rerun the full scenario against an already-consumed inventory and expect initial values.

1. Log in as admin. In inventory change INS-01 beef from **0.048 Bs/g to 0.056 Bs/g**, equivalent to **48 to 56 Bs/kg**. Open cost/margin impact.
2. Log in as cashier and enter:
   - Mesa 3: 6 PROD-01 + 4 PROD-04. Total Bs 208.
   - Para llevar: 4 PROD-01 + 4 PROD-03 + 2 PROD-05. Total Bs 216; **8 containers**, not 10.
   - Mesa 1: 2 PROD-03 + 2 PROD-04 + 2 PROD-05. Total Bs 80.
3. Log in as kitchen/bar in separate browser sessions if desired. Show food/beverages separated and move tickets pending -> preparing -> ready. Status changes must not deduct stock again.
4. Admin dashboard: 3 orders, Bs 504 sales, 26 items. Inventory: **440 g beef**, **500 g oranges**, **44 soda bottles**, **92 containers**. Beef/orange low-stock alerts.
5. Product costs at new beef price: classic Bs 12.52; special Bs 17.00; Trancapecho Bs 10.43 after display rounding. Margins decrease at unchanged sale prices.
6. Compare baseline rule with Groq advisory. If no fresh key is configured, explicitly show AI unavailable; do not claim a live model response. Review recommendations without applying them.
7. Switch ES/EN. The operational app runs on local servers after installation; calling Groq requires internet.

## Test evidence and impact

Backend automated tests exercise the same data and rejected-order invariant. The baseline is transparent arithmetic; Groq adds contextual language/reasoning, not authoritative accounting. Evaluate recommendation relevance, schema validity, response time and reviewer agreement on the same scenario; do not invent model-quality improvements or savings. Sales and quantities are demonstrated case values, not observed real business outcomes.

## Backup

Before presentation record the actual running demo or capture screenshots. Keep local data and installed dependencies. A video/presentation has not been generated or submitted by the code workflow.

## Verification observed during implementation

- Backend: 19 unittest cases passed.
- Frontend: 5 Vitest tests passed; TypeScript and Vite build passed.
- Browser: 2 Playwright checks passed, including the full official scenario in an isolated database and mobile navigation/sign-out.
- Live Groq: not executed; provider success/error cases are mocked in automated tests. A fresh local key is still required for live validation.
- No claim of measured AI advantage, real-world cost savings or production readiness is made.

