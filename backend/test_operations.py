"""Role isolation, assets, incidents and local-day public API regressions."""
from concurrent.futures import ThreadPoolExecutor
import unittest

from test_cash import CashFixture


class OperationsTest(CashFixture, unittest.TestCase):
    def test_cash_owner_isolation_and_staff_redaction(self):
        sid = self.call('POST', 'cash/sessions', {'opening_centavos': 100, 'reason': 'Admin opening'}).json()['id']
        self.assertIsNone(self.call('GET', 'cash/current', role='cashier').json())
        self.assertEqual(self.call('GET', 'cash/sessions', role='cashier').json(), [])
        self.reject('GET', f'cash/sessions/{sid}', status=403, role='cashier')
        self.reject('POST', f'cash/sessions/{sid}/close', {'counted_centavos': 100, 'reason': 'Not mine'}, 403, 'cashier')
        self.reject('POST', f'cash/sessions/{sid}/movements', {'kind': 'income', 'amount_centavos': 1, 'reason': 'Not mine', 'request_id': 'wrong'}, 403, 'cashier')
        self.reject('POST', 'orders', {'location': 'Mesa 1', 'items': {'PROD-01': 1}, 'payment_method': 'cash'}, 403, 'cashier')
        paid = self.pay(role='admin')
        self.assertEqual(paid.status_code, 201, paid.text)
        self.assertEqual(self.call('GET', 'orders', role='cashier').json(), [])
        self.assertTrue(self.call('GET', 'orders').json())
        staff = self.call('GET', 'orders', role='kitchen').json()
        self.assertTrue(staff)
        self.assertFalse(set(staff[0]) & {'payment_status', 'payment_method', 'paid_centavos', 'cash_session_id'})
        for role in ('cashier', 'kitchen', 'bar'):
            self.assertTrue(all(not (set(p) & {'cost', 'margin'}) for p in self.call('GET', 'products', role=role).json()))

    def test_cashier_own_income_not_expense_or_withdrawal_safe_replay(self):
        sid = self.call('POST', 'cash/sessions', {'opening_centavos': 100, 'reason': 'Own'}, 'cashier').json()['id']
        body = {'kind': 'income', 'amount_centavos': 100, 'reason': 'Float', 'request_id': 'float'}
        self.assertEqual(self.call('POST', f'cash/sessions/{sid}/movements', body, 'cashier').status_code, 200)
        for kind in ('expense', 'withdrawal'):
            self.reject('POST', f'cash/sessions/{sid}/movements', {**body, 'kind': kind}, 403, 'cashier')
        self.assertEqual(self.pay().status_code, 201)
        self.assertEqual(self.call('POST', f'cash/sessions/{sid}/close', {'counted_centavos': 3000, 'reason': 'Own close'}, 'cashier').status_code, 200)
        self.call('POST', 'cash/sessions', {'opening_centavos': 0, 'reason': 'New owner'})
        before = self.digest()
        self.assertEqual(self.pay().status_code, 200)
        self.assertEqual(self.call('POST', f'cash/sessions/{sid}/movements', body, 'cashier').status_code, 200)
        self.assertEqual(self.digest(), before)

    def test_two_cashiers_cannot_read_or_settle_each_others_records(self):
        created = self.call('POST', 'users', {'username': 'other_cashier', 'password': 'Another-local-password', 'role': 'cashier'})
        self.assertEqual(created.status_code, 201, created.text)
        login = self.client.post('/api/auth/login', json={'username': 'other_cashier', 'password': 'Another-local-password'})
        self.headers['other_cashier'] = {'Authorization': 'Bearer ' + login.json()['access_token']}
        sid = self.open(100)['id']
        self.assertEqual(self.pay().status_code, 201)
        self.assertIsNone(self.call('GET', 'cash/current', role='other_cashier').json())
        self.assertEqual(self.call('GET', 'cash/sessions', role='other_cashier').json(), [])
        self.assertEqual(self.call('GET', 'orders', role='other_cashier').json(), [])
        self.reject('POST', 'cash/sessions', {'opening_centavos': 0, 'reason': 'Other owner'}, 409, 'other_cashier')
        self.reject('POST', 'orders', {'location': 'Mesa 1', 'items': {'PROD-01': 1}, 'payment_method': 'cash', 'request_id': 'cash-intent'}, 403, 'other_cashier')
        self.reject('GET', f'cash/sessions/{sid}', status=403, role='other_cashier')
        self.assertEqual(self.call('GET', 'operations/summary', role='other_cashier').json()['orders'], 0)

    def asset(self):
        response = self.call('POST', 'assets', {'name': ' Apron ', 'category': 'uniform', 'unit': 'pieces'})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()['id']

    def test_assets_holder_balances_retry_and_independent_ledgers(self):
        aid = self.asset()
        inventory, movements = self.app.state.store.inventory(), self.app.state.store.movements()
        body = {'kind': 'receive', 'quantity': 10, 'reason': 'Delivery', 'request_id': 'receive'}
        self.assertEqual(self.call('POST', f'assets/{aid}/movements', body).json()['available'], 10)
        before = self.digest()
        self.assertEqual(self.call('POST', f'assets/{aid}/movements', body).status_code, 200)
        self.assertEqual(self.digest(), before)
        self.reject('POST', f'assets/{aid}/movements', {**body, 'quantity': 11})
        issue = {**body, 'kind': 'issue', 'quantity': 4, 'holder': 'Cook A', 'request_id': 'issue'}
        issued = self.call('POST', f'assets/{aid}/movements', issue)
        self.assertEqual((issued.json()['available'], issued.json()['issued']), (6, 4))
        self.reject('POST', f'assets/{aid}/movements', {**issue, 'kind': 'return', 'holder': 'Cook B', 'request_id': 'wrong'})
        returned = self.call('POST', f'assets/{aid}/movements', {**issue, 'kind': 'return', 'quantity': 2, 'request_id': 'return'})
        self.assertEqual((returned.json()['available'], returned.json()['issued']), (8, 2))
        written = self.call('POST', f'assets/{aid}/movements', {**body, 'kind': 'write_off', 'quantity': 8, 'request_id': 'writeoff'})
        self.assertEqual((written.json()['available'], written.json()['issued']), (0, 2))
        self.reject('POST', f'assets/{aid}/movements', {**body, 'kind': 'write_off', 'quantity': 1, 'request_id': 'over'})
        self.assertEqual(len(self.call('GET', f'assets/{aid}/movements').json()), 4)
        self.assertEqual(self.app.state.store.inventory(), inventory)
        self.assertEqual(self.app.state.store.movements(), movements)
        self.assertIsNone(self.call('GET', 'cash/current').json())

    def test_assets_validation_roles_concurrency_and_maintenance(self):
        aid = self.asset()
        for role in ('cashier', 'kitchen', 'bar'):
            for path in ('assets', f'assets/{aid}/movements', f'assets/{aid}/maintenance'):
                self.reject('GET', path, status=403, role=role)
        self.reject('POST', 'assets', {'name': ' ', 'category': 'uniform', 'unit': 'pieces'}, 422)
        body = {'kind': 'receive', 'quantity': 3, 'reason': 'Receive', 'request_id': 'parallel'}
        for amount in (True, 0, 1.5, 1000000001):
            self.reject('POST', f'assets/{aid}/movements', {**body, 'quantity': amount}, 422)
        self.reject('POST', f'assets/{aid}/movements', {**body, 'kind': 'issue'}, 422)
        self.reject('GET', 'assets/999/maintenance', status=404)
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: self.call('POST', f'assets/{aid}/movements', body), range(4)))
        self.assertTrue(all(r.status_code == 200 for r in results))
        self.assertEqual(self.call('GET', 'assets').json()[0]['available'], 3)
        for status in ('scheduled', 'in_progress', 'completed'):
            response = self.call('POST', f'assets/{aid}/maintenance', {'status': status, 'notes': '  Maintenance note  '})
            self.assertEqual(response.status_code, 201, response.text)
            self.assertEqual(response.json()['notes'], 'Maintenance note')
        self.assertEqual(len(self.call('GET', f'assets/{aid}/maintenance').json()), 3)

    def incident(self, **overrides):
        body = {'ingredient_id': 'INS-01', 'quantity': 10, 'kind': 'waste', 'priority': 'normal', 'reason': 'Spoiled'}
        response = self.call('POST', 'incidents', {**body, **overrides}, 'kitchen')
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()['id']

    def test_incident_approval_stock_atomic_once_and_station_isolation(self):
        iid = self.incident()
        self.assertEqual(self.call('GET', 'incidents', role='bar').json(), [])
        self.assertEqual(len(self.call('GET', 'incidents', role='kitchen').json()), 1)
        before = self.app.state.store.inventory()[0]['stock']
        self.reject('POST', f'incidents/{iid}/resolve', {'decision': 'approved', 'reason': 'Inspect'}, 422)
        self.reject('POST', f'incidents/{iid}/resolve', {'decision': 'approved', 'stock_effect': 'deduct_unreserved', 'reason': 'Denied'}, 403, 'kitchen')
        body = {'decision': 'approved', 'stock_effect': 'deduct_unreserved', 'reason': 'Confirmed raw loss'}
        with ThreadPoolExecutor(max_workers=4) as pool:
            responses = list(pool.map(lambda _: self.call('POST', f'incidents/{iid}/resolve', body), range(4)))
        self.assertEqual(sorted(r.status_code for r in responses), [200, 409, 409, 409])
        self.assertEqual(self.app.state.store.inventory()[0]['stock'], before - 10)
        iid = self.incident(quantity=999999)
        self.reject('POST', f'incidents/{iid}/resolve', body)
        rejected = self.call('POST', f'incidents/{iid}/resolve', {'decision': 'rejected', 'reason': 'Not confirmed'})
        self.assertEqual(rejected.json()['stock_effect'], 'none')
        self.reject('POST', f'incidents/{iid}/resolve', body)

    def test_order_linked_incident_never_double_deducts_and_validates_station(self):
        self.call('POST', 'orders', {'location': 'Mesa 1', 'items': {'PROD-01': 1, 'PROD-05': 1}}, 'cashier')
        lines = self.call('GET', 'orders').json()
        kitchen = next(l['id'] for l in lines if l['area'] == 'Cocina')
        bar = next(l['id'] for l in lines if l['area'] == 'Barra')
        body = {'ingredient_id': 'INS-01', 'quantity': 1, 'kind': 'damage', 'priority': 'urgent', 'reason': 'Dropped', 'order_line_id': bar}
        self.reject('POST', 'incidents', body, 403, 'kitchen')
        self.reject('POST', 'incidents', {**body, 'order_line_id': 999}, 404, 'kitchen')
        iid = self.incident(order_line_id=kitchen)
        inventory = self.app.state.store.inventory()
        movements = self.app.state.store.movements()
        self.reject('POST', f'incidents/{iid}/resolve', {'decision': 'approved', 'stock_effect': 'deduct_unreserved', 'reason': 'Double counted'}, 422)
        self.assertEqual(self.call('POST', f'incidents/{iid}/resolve', {'decision': 'approved', 'stock_effect': 'none', 'reason': 'Already reserved'}).status_code, 200)
        self.assertEqual(self.app.state.store.inventory(), inventory)
        self.assertEqual(self.app.state.store.movements(), movements)
        self.reject('POST', 'incidents', {**body, 'order_line_id': None, 'station': 'bar'}, 403, 'kitchen')
        self.reject('POST', 'incidents', {**body, 'order_line_id': None, 'ingredient_id': 'INS-04', 'quantity': .5}, 422, 'kitchen')
        self.reject('GET', 'incidents', status=403, role='cashier')

    def test_incident_cancelled_line_schema_and_rejection_effect_are_nonmutating(self):
        order = self.call('POST', 'orders', {'location': 'Mesa 1', 'items': {'PROD-01': 1}}, 'cashier').json()['id']
        line = self.call('GET', 'orders').json()[0]['id']
        self.call('POST', f'orders/{order}/cancel', {'reason': 'Cancelled'})
        body = {'ingredient_id': 'INS-01', 'quantity': 1, 'kind': 'damage', 'priority': 'normal', 'reason': 'Damaged'}
        self.reject('POST', 'incidents', {**body, 'order_line_id': line}, 409, 'kitchen')
        self.reject('POST', 'incidents', {**body, 'quantity': True}, 422, 'kitchen')
        self.reject('POST', 'incidents', body, 422)
        iid = self.incident()
        self.reject('POST', f'incidents/{iid}/resolve', {'decision': 'rejected', 'stock_effect': 'deduct_unreserved', 'reason': 'Reject'}, 422)
        self.reject('POST', 'incidents/999/resolve', {'decision': 'rejected', 'reason': 'Unknown'}, 404)

    def test_summary_local_day_owner_scope_refund_recording_and_privacy(self):
        sid = self.call('POST', 'cash/sessions', {'opening_centavos': 5000, 'reason': 'Own'}, 'cashier').json()['id']
        oid = self.pay().json()['id']
        admin_order = self.pay('qr', 'admin-qr', 'PROD-05', 'admin').json()['id']
        self.call('POST', f'orders/{oid}/refund', {'reason': 'Refund'})
        self.incident()
        aid = self.asset()
        self.call('POST', f'assets/{aid}/maintenance', {'status': 'scheduled', 'notes': 'Inspect'})
        with self.app.state.store.connect() as db:
            # Local Nov 28 starts at UTC04:00, not midnight UTC.
            db.execute("UPDATE orders SET created_at='2026-11-28 03:59:59' WHERE id=?", (admin_order,))
            db.execute("UPDATE orders SET created_at='2026-11-28 04:00:00' WHERE id=?", (oid,))
            for table in ('order_payments', 'order_refunds'):
                db.execute(f"UPDATE {table} SET created_at='2026-11-29 03:59:59'")
            db.execute("UPDATE cash_sessions SET opened_at='2026-11-28 04:00:00'")
        all_data = self.call('GET', 'operations/summary?date=2026-11-28')
        self.assertEqual(all_data.status_code, 200, all_data.text)
        data = all_data.json()
        self.assertEqual((data['scope'], data['orders'], data['cash_collected_centavos'], data['qr_collected_centavos'], data['cash_refunded_centavos']), ('all', 1, 2800, 800, 2800))
        self.assertEqual(data['maintenance_pending'], 1)
        own = self.call('GET', 'operations/summary?date=2026-11-28', role='cashier').json()
        self.assertEqual((own['scope'], own['orders'], own['qr_collected_centavos'], own['cash_refunded_centavos']), ('own', 1, 0, 0))
        for key in ('expense_centavos', 'withdrawal_centavos', 'pending_requests', 'pending_incidents', 'maintenance_pending'):
            self.assertIsNone(own[key])
        previous = self.call('GET', 'operations/summary?date=2026-11-27').json()
        self.assertEqual(previous['orders'], 1)
        self.reject('GET', 'operations/summary?date=2026-02-30', status=422)
        self.reject('GET', 'operations/summary?date=2026-1-1', status=422)
        for role in ('kitchen', 'bar'):
            self.reject('GET', 'operations/summary', status=403, role=role)
