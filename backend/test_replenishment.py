"""Replenishment coordination never performs an inventory transaction."""
from concurrent.futures import ThreadPoolExecutor
import unittest
from test_cash import CashFixture


class ReplenishmentTest(CashFixture, unittest.TestCase):
    def test_requests_station_catalog_fulfillment_and_inventory_invariance(self):
        catalog = self.call('GET', 'replenishment/ingredients', role='kitchen')
        self.assertEqual(catalog.status_code, 200, catalog.text)
        self.assertTrue(all(set(i) == {'id', 'name', 'unit'} for i in catalog.json()))
        inventory = self.app.state.store.inventory()
        movements = self.app.state.store.movements()
        body = {'ingredient_id': 'INS-01', 'quantity': 250.5, 'priority': 'urgent', 'reason': '  Running low  '}
        created = self.call('POST', 'replenishment/requests', body, 'kitchen')
        self.assertEqual(created.status_code, 201, created.text)
        request = created.json()
        self.assertEqual(request['station'], 'kitchen')
        self.assertEqual(request['actor'], 'kitchen')
        self.assertEqual(request['reason'], 'Running low')
        self.assertEqual(request['status'], 'pending')
        self.assertEqual(self.call('GET', 'replenishment/requests', role='bar').json(), [])
        self.assertEqual(len(self.call('GET', 'replenishment/requests', role='admin').json()), 1)
        rid = request['id']
        self.assertEqual(self.call('POST', f'replenishment/requests/{rid}/resolve', {'status': 'in_progress', 'reason': 'Purchasing'}).status_code, 200)
        fulfilled = self.call('POST', f'replenishment/requests/{rid}/resolve', {'status': 'fulfilled', 'reason': 'Received via inventory purchase'})
        self.assertEqual(fulfilled.status_code, 200, fulfilled.text)
        self.assertEqual(fulfilled.json()['resolved_by'], 'admin')
        self.reject('POST', f'replenishment/requests/{rid}/resolve', {'status': 'rejected', 'reason': 'Too late'})
        self.assertEqual(self.app.state.store.inventory(), inventory)
        self.assertEqual(self.app.state.store.movements(), movements)

    def test_request_validation_and_permissions_are_nonmutating(self):
        body = {'ingredient_id': 'INS-04', 'quantity': 1, 'priority': 'normal', 'reason': 'Need eggs'}
        cases = [({**body, 'quantity': 0}, 422, 'kitchen'),
                 ({**body, 'quantity': True}, 422, 'kitchen'),
                 ({**body, 'quantity': 0.5}, 422, 'kitchen'),
                 ({**body, 'quantity': '1'}, 422, 'kitchen'),
                 ({**body, 'ingredient_id': 'missing'}, 404, 'kitchen'),
                 ({**body, 'station': 'bar'}, 403, 'kitchen'),
                 ({**body, 'reason': ' '}, 422, 'kitchen'),
                 ({**body, 'priority': 'critical'}, 422, 'kitchen'),
                 (body, 422, 'admin'), (body, 403, 'cashier')]
        for payload, status, role in cases:
            self.reject('POST', 'replenishment/requests', payload, status, role)
        for path in ('replenishment/ingredients', 'replenishment/requests'):
            self.reject('GET', path, status=403, role='cashier')
        self.reject('POST', 'replenishment/requests/999/resolve', {'status': 'fulfilled', 'reason': 'Unknown'}, 404)
        created = self.call('POST', 'replenishment/requests', {**body, 'station': 'bar'}, 'admin')
        self.assertEqual(created.status_code, 201, created.text)
        rid = created.json()['id']
        self.reject('POST', f'replenishment/requests/{rid}/resolve', {'status': 'fulfilled', 'reason': 'Denied'}, 403, 'bar')
        self.reject('POST', f'replenishment/requests/{rid}/resolve', {'status': 'pending', 'reason': 'Invalid'}, 422)
        self.assertEqual(len(self.call('GET', 'replenishment/requests', role='bar').json()), 1)

    def test_request_terminal_resolution_serializes(self):
        body = {'ingredient_id': 'INS-01', 'quantity': 1, 'priority': 'normal', 'reason': 'Need beef'}
        rid = self.call('POST', 'replenishment/requests', body, 'kitchen').json()['id']
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda status: self.call('POST', f'replenishment/requests/{rid}/resolve', {'status': status, 'reason': 'Decision'}), ('fulfilled', 'rejected')))
        self.assertEqual(sorted(r.status_code for r in results), [200, 409])

    def test_reasons_are_trimmed_before_length_validation(self):
        body = {'ingredient_id': 'INS-01', 'quantity': 1, 'priority': 'normal', 'reason': ' ' * 500 + 'Need beef '}
        created = self.call('POST', 'replenishment/requests', body, 'kitchen')
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()['reason'], 'Need beef')


