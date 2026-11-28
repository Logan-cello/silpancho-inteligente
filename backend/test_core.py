import tempfile
import unittest
import sqlite3
from contextlib import closing
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from core import Store, InsufficientStock


class OfficialScenarioTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store(Path(self.tmp.name) / 'demo.db')
        self.store.initialize()

    def tearDown(self):
        self.tmp.cleanup()

    def test_official_orders_and_destinations(self):
        self.store.place_order('Mesa 3', {'PROD-01': 6, 'PROD-04': 4})
        self.store.place_order('Para llevar', {'PROD-01': 4, 'PROD-03': 4, 'PROD-05': 2})
        self.store.place_order('Mesa 1', {'PROD-03': 2, 'PROD-04': 2, 'PROD-05': 2})
        stocks = {i['id']: i for i in self.store.inventory()}
        self.assertEqual(stocks['INS-01']['stock'], 440)
        self.assertEqual(stocks['INS-11']['stock'], 500)
        self.assertEqual(stocks['INS-13']['stock'], 92)
        self.assertTrue(stocks['INS-01']['low'])
        self.assertTrue(stocks['INS-11']['low'])
        self.assertEqual({x['area'] for x in self.store.order_lines()}, {'Cocina', 'Barra'})

    def test_insufficient_stock_rolls_back_all_changes(self):
        before = self.store.inventory()
        with self.assertRaises(InsufficientStock):
            self.store.place_order('Mesa 1', {'PROD-01': 100, 'PROD-04': 1})
        self.assertEqual(self.store.inventory(), before)
        self.assertEqual(self.store.order_lines(), [])

    def test_price_change_recalculates_cost(self):
        self.store.update_cost('INS-01', 0.056)
        products = {p['id']: p for p in self.store.products()}
        self.assertAlmostEqual(products['PROD-01']['cost'], 12.52, places=2)
        self.assertAlmostEqual(products['PROD-03']['cost'], 10.425, places=3)

    def test_later_ingredient_shortage_rolls_back_prior_deductions(self):
        before = self.store.inventory()
        with self.assertRaises(InsufficientStock):
            self.store.place_order('Mesa 1', {'PROD-01': 1, 'PROD-04': 8})
        self.assertEqual(self.store.inventory(), before)
        self.assertEqual(self.store.order_lines(), [])
        with self.store.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM audit_logs').fetchone()[0], 0)

    def test_concurrent_orders_serialize_stock_and_audit(self):
        def buy(_):
            try:
                self.store.place_order('Mesa 1', {'PROD-04': 1})
                return True
            except InsufficientStock:
                return False
        with ThreadPoolExecutor(max_workers=12) as pool:
            results = list(pool.map(buy, range(20)))
        self.assertEqual(sum(results), 7)
        self.assertEqual(next(i['stock'] for i in self.store.inventory() if i['id'] == 'INS-11'), 0)
        self.assertEqual(len(self.store.order_lines()), 7)
        with self.store.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM orders').fetchone()[0], 7)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM audit_logs').fetchone()[0], 7)
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_existing_database_evolves_without_resetting_data(self):
        self.store.place_order('Para llevar', {'PROD-03': 1})
        self.store.update_cost('INS-01', 0.056)
        before = self.store.inventory()
        self.store.initialize()
        self.assertEqual(self.store.inventory(), before)
        self.assertEqual(len(self.store.order_lines()), 1)
        self.assertEqual(self.store.order_lines()[0]['status'], 'pending')

    def test_legacy_order_line_schema_receives_pending_status(self):
        legacy_path = Path(self.tmp.name) / 'legacy.db'
        with closing(sqlite3.connect(legacy_path)) as db:
            db.executescript('''
                CREATE TABLE orders(id INTEGER PRIMARY KEY,location TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
                CREATE TABLE order_lines(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id),product_id TEXT NOT NULL REFERENCES products(id),quantity INTEGER NOT NULL CHECK(quantity>0),price REAL NOT NULL,area TEXT NOT NULL);
                INSERT INTO orders(id,location) VALUES(7,'Mesa 3');
                INSERT INTO order_lines(id,order_id,product_id,quantity,price,area) VALUES(9,7,'PROD-01',2,28,'Cocina');
            ''')
        legacy = Store(legacy_path)
        legacy.initialize()
        self.assertEqual(legacy.order_lines()[0]['id'], 9)
        self.assertEqual(legacy.order_lines()[0]['status'], 'pending')
        self.assertEqual(legacy.dashboard()['sales'], 56)

    def test_core_rejects_nonfinite_or_boolean_costs(self):
        before = self.store.inventory()
        for value in (float('nan'), float('inf'), -1, True, '0.056'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.store.update_cost('INS-01', value)
        self.assertEqual(self.store.inventory(), before)

if __name__ == '__main__':
    unittest.main()

