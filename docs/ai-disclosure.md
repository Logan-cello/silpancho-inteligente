# Draft AI-use declaration

Review and complete this declaration as the team before submission.

- Tool used: Codex/ChatGPT for implementation assistance, test design, documentation and code inspection. Groq is the selected runtime AI provider, configured only with a fresh local key.
- AI-assisted parts: application scaffolding, API/domain integration, frontend UI, automated test code and documentation.
- GitHub assistance: GitHub Copilot (Copilot SDK in VS Code) helped organize project folders and frontend files, update documentation, inspect repository status, and prepare commit/push instructions. The assistant created and pushed commit `bb86c43` for the setup/start scripts; the team handled subsequent commits and pushes.
- Team decisions: selection of problem, stack, Groq provider and approval of cost-impact recommendations as the runtime AI focus. The team must review, understand and be able to explain all submitted code.
- Data source: the supplied Hackathon Cochabamba 2026 reference PDFs for Silpanchería El Valle. The app uses reference/demo business data and no real customer personal data.
- Mitigations: no model-controlled SQL/writes; bounded aggregated context; schema validation; explicit provider-unavailable states; deterministic inventory/cost calculations; role authorization; keys outside source control; human review before any manual decision.
- Exposed credentials must be revoked. Do not claim that a new key is valid or that live Groq evaluation succeeded until the team verifies it.
- Pending team statement: identify each member's direct contributions and list the final model, evaluation cases/results, actual deployment costs and any limitations presented to the jury.

## V2 extension

V2 persists paired baseline/provider evaluation attempts from the same business snapshot, human review and observed elapsed times. Provider-unavailable attempts contain no fabricated AI advice. Aggregate evidence and reviewer acceptance are not claims of model accuracy or measured business improvement. V2 account and backup records are never model context. Runtime Groq calls remain unverified until a real usable key is configured locally.
