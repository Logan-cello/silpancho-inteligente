# Cash-day operations

This local feature records manually confirmed payments. Selecting QR does not scan a bank account, verify a transfer or generate a banking QR. Confirm receipt externally before marking a QR order paid.

## Open, sell, count and close

1. Admin/cashier opens the single active cash session with the physical opening float in bolivianos and a reason. Opening cash is not sales revenue.
2. Orders entered through the UI are fully paid in one method: cash or QR. Payment and ingredient reservation commit together. The UI requires an open session. Partial/split payments and credit sales are outside this slice.
3. Cash shows collections and refunds separately by method. Cash income requires amount, actor and reason. Expenses and withdrawals are administrator-only. Cashiers can operate and inspect only their own turn, while the administrator supervises all. An expense entry records money movement only; it does not receive stock or create a purchase automatically.
4. Expected physical cash equals opening float plus cash collections and other cash income, less expenses, withdrawals and cash refunds. QR net equals recorded QR collections minus QR refunds; it is not the bank balance. Different sessions may have negative QR net when refunding a previous session's payment.
5. At close the cashier counts physical cash and records a reason. Difference equals counted minus expected: negative means shortage, positive means surplus. Closed reports cannot be silently rewritten. Open another session for a handover; record the amount actually received rather than automatically moving the prior float.

Example: opening Bs200 + cash sales Bs28 - expense Bs20 yields expected cash Bs208. A QR sale Bs8 is reported separately. Counting Bs207 gives a shortage of Bs1, not a QR shortage.

## Cancellation and refunds

Inventory cancellation and money refunds are independent. Cancelling an eligible pending order returns its recorded stock reservation, not money. An administrator can explicitly record a full refund once in the original method. It reduces the current open session, preserving the original closed report. Refunding money never restores stock. The system records a confirmed refund, not a bank transfer or automatic cash disbursement.

Legacy API orders that omit payment method remain explicitly unrecorded. Do not treat them as collected cash or fabricate past banking records. Existing V1/V2 data and original reports remain intact.

## Kitchen and bar replenishment

Staff request an ingredient quantity with a reason and normal/urgent priority. Admin sees all requests and advances them to in-progress, fulfilled or rejected; station staff see their station. Marking fulfilled records coordination, not stock receipt. Admin must separately receive the real purchase in Inventory. Requests never autonomously buy supplies or change stock. The request list refreshes periodically; there is no bank integration or push notification service.

## Security and limitations

Money uses integer centavos with strict bounded validation. State changes are serialized in SQLite; paid order retries and manual cash movement retries carry actor-scoped identifiers. Only one cash session can be open. Sensitive reports require admin/cashier; kitchen/bar cannot view money. All mutating tests use disposable databases, never the real restaurant database. This is operational cash tracking, not fiscal invoicing, bank reconciliation or accounting certification.

## Operational roles and workspace

- Administrator supervises all orders, cash sessions, costs, reports and users. Asset accounting is separate from food ingredients. Only administrators receive product cost and margin fields.
- Cashier sees their own orders, turn history and recorded daily statistics. They cannot inspect another cashier's turn, record an expense/withdrawal or issue a refund. A cashier cannot register a paid order into someone else's active turn.
- Kitchen and bar see only their station's preparation tickets and operational requests/incidents, never payment metadata or financial reports. They cannot directly change stock. Each person should have an individual account.
- Staff report waste/damage with quantities and reasons. An administrator approves once, selecting no stock effect for already-reserved/prepared food; only explicit unreserved ingredient loss may reduce stock. Rejected reports never alter inventory. Incident approval and movement are one atomic transaction.
- Assets (equipment, utensils, uniforms) use whole-unit receive/issue/return/write-off records. Issues and returns identify the holder. Maintenance is a separate dated log; it does not change stock or cash automatically.
- Daily statistics use America/La_Paz dates; payment/refund amounts follow when they were recorded. Opening funds never count as revenue. Recorded QR totals are not actual bank balances.

Navigation keeps the active task focused: New order/History, Current cash/History, and Tickets/Requests/Incidents. Main actions stay reachable and forms open in labelled dismissible panels instead of stacking vertically. Server-side permissions remain authoritative regardless of hidden buttons or tabs.