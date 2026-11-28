"""Cash-day public API regressions using only isolated temporary databases."""
import hashlib
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from api import create_app


class CashFixture:
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'JWT_SECRET': 'test-secret-' * 4,
                                           'DEMO_PASSWORD': 'Testing-local-password', 'GROQ_API_KEY': ''})
        self.env.start()
        with patch('api.load_dotenv'):
            self.app = create_app(Path(self.tmp.name) / 'cash.db')
        self.client = TestClient(self.app)
        self.headers = {}
        for role in ('admin', 'cashier', 'kitchen', 'bar'):
            response = self.client.post('/api/auth/login', json={
                'username': role, 'password': 'Testing-local-password'})
            self.assertEqual(response.status_code, 200)
            self.headers[role] = {'Authorization': 'Bearer ' + response.json()['access_token']}

    def tearDown(self):
        self.client.close()
        self.env.stop()
        self.tmp.cleanup()

    def call(self, method, path, body=None, role='admin'):
        return self.client.request(method, '/api/' + path, json=body, headers=self.headers[role])

    def digest(self):
        with self.app.state.store.connect() as db:
            names = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
            data = {n: [tuple(r) for r in db.execute('SELECT * FROM ' + n + ' ORDER BY rowid')] for n in names}
        return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()

    def reject(self, method, path, body=None, status=409, role='admin'):
        before = self.digest()
        response = self.call(method, path, body, role)
        self.assertEqual(response.status_code, status, response.text)
        self.assertIsInstance(response.json()['detail'], str)
        self.assertEqual(self.digest(), before)
        return response

    def open(self, opening=20000):
        result = self.call('POST', 'cash/sessions', {'opening_centavos': opening, 'reason': 'Opening count'}, 'cashier')
        self.assertEqual(result.status_code, 201, result.text)
        return result.json()

    def pay(self, method='cash', key='cash-intent', product='PROD-01', role='cashier'):
        body = {'location': 'Mesa 1', 'items': {product: 1}, 'request_id': key}
        if method is not None:
            body['payment_method'] = method
        return self.call('POST', 'orders', body, role)


class CashTest(CashFixture, unittest.TestCase):

    def test_cash_day_and_immutable_closed_report(self):
        self.assertIsNone(self.call('GET', 'cash/current').json())
        session = self.open()
        sid = session['id']
        self.assertEqual(session['expected_cash_centavos'], 20000)
        cash = self.pay()
        self.assertEqual(cash.status_code, 201, cash.text)
        self.assertEqual({k: cash.json()[k] for k in ('payment_status', 'payment_method', 'paid_centavos', 'cash_session_id')},
                         {'payment_status': 'paid', 'payment_method': 'cash', 'paid_centavos': 2800, 'cash_session_id': sid})
        self.assertEqual(self.pay('qr', 'qr-intent', 'PROD-05').status_code, 201)
        moved = self.call('POST', f'cash/sessions/{sid}/movements', {
            'kind': 'expense', 'amount_centavos': 2000, 'reason': '  Supplies  ', 'request_id': 'expense-1'})
        self.assertEqual(moved.status_code, 200, moved.text)
        self.assertEqual(moved.json()['expected_cash_centavos'], 20800)
        self.assertEqual(moved.json()['qr_net_centavos'], 800)
        self.assertEqual(moved.json()['movements'][0]['reason'], 'Supplies')
        closed = self.call('POST', f'cash/sessions/{sid}/close', {'counted_centavos': 20700, 'reason': 'Counted short'})
        self.assertEqual(closed.status_code, 200, closed.text)
        self.assertEqual(closed.json()['difference_centavos'], -100)
        self.assertEqual(closed.json()['closed_by'], 'admin')
        self.assertIsNone(self.call('GET', 'cash/current').json())
        self.reject('POST', f'cash/sessions/{sid}/close', {'counted_centavos': 20700, 'reason': 'Again'})
        self.reject('POST', f'cash/sessions/{sid}/movements', {'kind': 'income', 'amount_centavos': 1, 'reason': 'Late', 'request_id': 'late'})
        # A retry is observational, even after close; no new settlement or stock reservation.
        before = self.digest()
        replay = self.pay()
        self.assertEqual(replay.status_code, 200, replay.text)
        self.assertTrue(replay.json()['replayed'])
        self.assertEqual(self.digest(), before)
        newer = self.open(5000)
        inventory = self.app.state.store.inventory()
        refunded = self.call('POST', f"orders/{cash.json()['id']}/refund", {'reason': 'Customer return'})
        self.assertEqual(refunded.status_code, 200, refunded.text)
        self.assertEqual(self.app.state.store.inventory(), inventory)
        self.assertEqual(self.call('GET', 'cash/current').json()['expected_cash_centavos'], 2200)
        self.assertEqual(self.call('GET', 'cash/current').json()['cash_refunded_centavos'], 2800)
        self.assertEqual(self.call('GET', f'cash/sessions/{sid}').json(), closed.json())
        self.assertEqual([s['id'] for s in self.call('GET', 'cash/sessions').json()], [newer['id'], sid])

    def test_payment_rejection_atomicity_and_legacy_hash_compatibility(self):
        self.reject('POST', 'orders', {'location': 'Mesa 1', 'items': {'PROD-01': 1}, 'payment_method': 'cash'})
        legacy = self.pay(None, 'legacy')
        self.assertEqual(legacy.status_code, 201, legacy.text)
        self.assertEqual(legacy.json()['payment_status'], 'unrecorded')
        self.assertIsNone(legacy.json()['payment_method'])
        with self.app.state.store.connect() as db:
            expected = hashlib.sha256(json.dumps({'location': 'Mesa 1', 'items': {'PROD-01': 1}}, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
            self.assertEqual(db.execute('SELECT request_hash FROM orders WHERE id=?', (legacy.json()['id'],)).fetchone()[0], expected)
        self.reject('POST', f"orders/{legacy.json()['id']}/refund", {'reason': 'Not paid'})
        self.open()
        self.assertEqual(self.pay().status_code, 201)
        self.reject('POST', 'orders', {'location': 'Mesa 1', 'items': {'PROD-01': 1}, 'request_id': 'cash-intent', 'payment_method': 'qr'}, role='cashier')
        self.reject('POST', 'orders', {'location': 'Mesa 1', 'items': {'PROD-01': 1, 'PROD-04': 1000}, 'request_id': 'stock', 'payment_method': 'qr'})
        self.reject('POST', 'orders', {'location': 'Mesa 1', 'items': {'PROD-01': 1}, 'payment_method': 'card'}, 422)
        self.assertEqual(self.pay('qr', 'cash-intent', role='admin').status_code, 201)
        lines = self.call('GET', 'orders').json()
        self.assertEqual({r['payment_status'] for r in lines}, {'paid', 'unrecorded'})

    def test_strict_money_rejections_and_roles_are_nonmutating(self):
        for amount in (True, 1.0, '200', -1, 100000000001):
            self.reject('POST', 'cash/sessions', {'opening_centavos': amount, 'reason': 'Opening'}, 422)
        for reason in (' ', '', 'a' * 501):
            self.reject('POST', 'cash/sessions', {'opening_centavos': 0, 'reason': reason}, 422)
        sid = self.open(100)['id']
        self.reject('POST', 'cash/sessions', {'opening_centavos': 1, 'reason': 'Duplicate'})
        self.reject('GET', 'cash/sessions/999', status=404)
        for amount in (0, True, 0.1, '1', -1, 100000000001):
            self.reject('POST', f'cash/sessions/{sid}/movements', {'kind': 'income', 'amount_centavos': amount, 'reason': 'Reason', 'request_id': 'bad'}, 422)
        self.reject('POST', f'cash/sessions/{sid}/movements', {'kind': 'expense', 'amount_centavos': 101, 'reason': 'Overdraw', 'request_id': 'over'})
        for role in ('kitchen', 'bar'):
            for path in ('cash/current', 'cash/sessions', f'cash/sessions/{sid}'):
                self.reject('GET', path, status=403, role=role)
            self.reject('POST', 'cash/sessions', {'opening_centavos': 0, 'reason': 'Denied'}, 403, role)
            self.reject('POST', f'cash/sessions/{sid}/close', {'counted_centavos': 0, 'reason': 'Denied'}, 403, role)
        self.assertEqual(self.client.get('/api/cash/current').status_code, 401)
        self.assertEqual(self.call('GET', 'cash/current', role='cashier').status_code, 200)

    def test_movements_idempotency_income_expense_withdrawal_and_replay(self):
        sid = self.open(100)['id']
        body = {'kind': 'income', 'amount_centavos': 30, 'reason': 'Float top-up', 'request_id': 'movement'}
        self.assertEqual(self.call('POST', f'cash/sessions/{sid}/movements', body).status_code, 200)
        before = self.digest()
        self.assertEqual(self.call('POST', f'cash/sessions/{sid}/movements', body).status_code, 200)
        self.assertEqual(self.digest(), before)
        self.reject('POST', f'cash/sessions/{sid}/movements', {**body, 'amount_centavos': 31})
        for kind, amount in (('expense', 20), ('withdrawal', 10)):
            self.assertEqual(self.call('POST', f'cash/sessions/{sid}/movements', {**body, 'kind': kind, 'amount_centavos': amount, 'request_id': kind}).status_code, 200)
        current = self.call('GET', 'cash/current').json()
        self.assertEqual([current[k] for k in ('income_centavos', 'expense_centavos', 'withdrawal_centavos', 'expected_cash_centavos')], [30, 20, 10, 100])
        self.assertEqual(self.call('POST', f'cash/sessions/{sid}/close', {'counted_centavos': 100, 'reason': 'Balanced'}).status_code, 200)
        before = self.digest()
        self.assertEqual(self.call('POST', f'cash/sessions/{sid}/movements', body).status_code, 200)
        self.assertEqual(self.digest(), before)

    def test_refund_once_original_method_independent_cancellation_and_current_session(self):
        sid = self.open(0)['id']
        order = self.pay('qr').json()['id']
        self.reject('POST', f'orders/{order}/refund', {'reason': 'Denied'}, 403, 'cashier')
        self.assertEqual(self.call('POST', f'orders/{order}/cancel', {'reason': 'Cancelled'}).status_code, 200)
        self.assertEqual(self.call('GET', 'cash/current').json()['qr_net_centavos'], 2800)
        self.assertEqual(self.call('POST', f'cash/sessions/{sid}/close', {'counted_centavos': 0, 'reason': 'Balanced'}).status_code, 200)
        self.reject('POST', f'orders/{order}/refund', {'reason': 'No open session'})
        self.open(0)
        inventory = self.app.state.store.inventory()
        self.assertEqual(self.call('POST', f'orders/{order}/refund', {'reason': 'Return'}).status_code, 200)
        self.assertEqual(self.app.state.store.inventory(), inventory)
        self.assertEqual(self.call('GET', 'cash/current').json()['qr_net_centavos'], -2800)
        self.reject('POST', f'orders/{order}/refund', {'reason': 'Duplicate'})
        self.reject('POST', 'orders/999/refund', {'reason': 'Unknown'}, 404)
        self.assertEqual(self.call('GET', 'orders').json()[0]['payment_status'], 'refunded')

    def test_concurrent_open_paid_order_movement_refund_and_close_outflow_races(self):
        with ThreadPoolExecutor(max_workers=4) as pool:
            responses = list(pool.map(lambda _: self.call('POST', 'cash/sessions', {'opening_centavos': 0, 'reason': 'Opening'}, 'cashier'), range(4)))
        self.assertEqual(sorted(r.status_code for r in responses), [201, 409, 409, 409])
        sid = next(r.json()['id'] for r in responses if r.status_code == 201)
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: self.pay(), range(4)))
        self.assertEqual(sorted(r.status_code for r in results), [200, 200, 200, 201])
        oid = results[0].json()['id']
        inventory = self.app.state.store.inventory()
        with ThreadPoolExecutor(max_workers=4) as pool:
            responses = list(pool.map(lambda _: self.call('POST', f'orders/{oid}/refund', {'reason': 'Return'}), range(4)))
        self.assertEqual(sorted(r.status_code for r in responses), [200, 409, 409, 409])
        self.assertEqual(self.app.state.store.inventory(), inventory)
        body = {'kind': 'income', 'amount_centavos': 100, 'reason': 'Float', 'request_id': 'same'}
        with ThreadPoolExecutor(max_workers=4) as pool:
            responses = list(pool.map(lambda _: self.call('POST', f'cash/sessions/{sid}/movements', body), range(4)))
        self.assertTrue(all(r.status_code == 200 for r in responses))
        self.assertEqual(self.call('GET', 'cash/current').json()['income_centavos'], 100)
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda n: self.call('POST', f'cash/sessions/{sid}/movements', {**body, 'kind': 'withdrawal', 'request_id': str(n)}), range(2)))
        self.assertEqual(sorted(r.status_code for r in results), [200, 409])
        with self.app.state.store.connect() as db:
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_cash_refund_insufficient_new_session_and_close_payment_race(self):
        sid = self.open(0)['id']
        order = self.pay().json()['id']
        self.assertEqual(self.call('POST', f'cash/sessions/{sid}/close', {'counted_centavos': 2800, 'reason': 'Handover'}).status_code, 200)
        next_id = self.open(0)['id']
        self.reject('POST', f'orders/{order}/refund', {'reason': 'Cannot overdraw'})
        with ThreadPoolExecutor(max_workers=2) as pool:
            close = pool.submit(self.call, 'POST', f'cash/sessions/{next_id}/close', {'counted_centavos': 0, 'reason': 'Concurrent close'})
            payment = pool.submit(self.pay, 'qr', 'close-race', 'PROD-05')
            closed, paid = close.result(), payment.result()
        self.assertEqual(closed.status_code, 200, closed.text)
        self.assertIn(paid.status_code, (201, 409), paid.text)
        snapshot = self.call('GET', f'cash/sessions/{next_id}').json()
        self.assertEqual(snapshot['qr_collected_centavos'], 800 if paid.status_code == 201 else 0)
        self.assertEqual(snapshot, closed.json())
        before = self.digest()
        self.app.state.store.initialize()
        self.assertEqual(self.digest(), before)

    def test_fractional_menu_prices_settle_exact_centavos(self):
        self.open(0)
        with self.app.state.store.connect() as db:
            db.execute("UPDATE products SET price=0.29 WHERE id='PROD-05'")
        paid = self.call('POST', 'orders', {'location': 'Mesa 1', 'items': {'PROD-05': 3}, 'payment_method': 'cash', 'request_id': 'fractional'})
        self.assertEqual(paid.status_code, 201, paid.text)
        self.assertEqual(paid.json()['paid_centavos'], 87)
        self.assertEqual(paid.json()['total'], 0.87)
        self.assertEqual(self.call('GET', 'cash/current').json()['expected_cash_centavos'], 87)


if __name__ == '__main__':
    unittest.main()
