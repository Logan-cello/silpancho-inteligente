"""SQLite inventory transactions and exact recipe costing for the local MVP."""
import hashlib
import json
import math
import sqlite3
from collections import Counter
from contextlib import contextmanager
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path


def money(value):
    return float(Decimal(str(value)).quantize(Decimal('.01'), rounding=ROUND_HALF_UP))

INGREDIENTS = [
 ('INS-01','Carne de res','g',2500,1500,.048),('INS-02','Arroz blanco','g',5000,2000,.008),
 ('INS-03','Papa blanca','g',6000,2500,.006),('INS-04','Huevo fresco','unid',60,24,.9),
 ('INS-05','Pan molido','g',2000,800,.014),('INS-06','Pan marraqueta','unid',30,12,1.2),
 ('INS-07','Tomate fresco','g',2500,1000,.008),('INS-08','Cebolla roja','g',2000,800,.007),
 ('INS-09','Locoto fresco','g',600,200,.015),('INS-10','Aceite vegetal','ml',4000,1500,.016),
 ('INS-11','Naranja fresca','g',3500,2000,.0072),('INS-12','Soda 500 ml','unid',48,20,4.5),
 ('INS-13','Envase desechable','unid',100,30,.8),
]
PRODUCTS = [('PROD-01','Silpancho clásico','Cocina',28),('PROD-02','Silpancho especial','Cocina',35),('PROD-03','Trancapecho','Cocina',22),('PROD-04','Jugo de naranja','Barra',10),('PROD-05','Soda personal','Barra',8)]
RECIPES = {
 'PROD-01': {'01':140,'02':120,'03':180,'04':1,'05':30,'07':50,'08':30,'09':10,'10':35},
 'PROD-02': {'01':200,'02':120,'03':180,'04':2,'05':40,'07':50,'08':30,'09':10,'10':40},
 'PROD-03': {'06':1,'01':110,'02':60,'03':80,'04':1,'05':25,'07':30,'08':20,'09':5,'10':25},
 'PROD-04': {'11':500}, 'PROD-05': {'12':1},
}

class InsufficientStock(ValueError):
    pass

try:
    from .v2_store import V2Store, Conflict, migrate
    from .cash_store import CashStore, centavos, migrate_cash
    from .replenishment_store import ReplenishmentStore, migrate_replenishment
    from .operations_store import OperationsStore, migrate_operations
except ImportError:
    from v2_store import V2Store, Conflict, migrate
    from cash_store import CashStore, centavos, migrate_cash
    from replenishment_store import ReplenishmentStore, migrate_replenishment
    from operations_store import OperationsStore, migrate_operations


class Store(V2Store, CashStore, ReplenishmentStore, OperationsStore):
    def __init__(self, path):
        self.path = str(path)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys = ON')
        try:
            with db:
                yield db
        finally:
            db.close()

    def initialize(self):
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.execute('PRAGMA journal_mode = WAL')
            db.executescript('''
            CREATE TABLE IF NOT EXISTS ingredients(id TEXT PRIMARY KEY,name TEXT NOT NULL,unit TEXT NOT NULL,stock REAL NOT NULL CHECK(stock>=0),minimum REAL NOT NULL CHECK(minimum>=0),cost REAL NOT NULL CHECK(cost>=0));
            CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,name TEXT NOT NULL,area TEXT NOT NULL,price REAL NOT NULL CHECK(price>=0));
            CREATE TABLE IF NOT EXISTS recipes(product_id TEXT NOT NULL REFERENCES products(id),ingredient_id TEXT NOT NULL REFERENCES ingredients(id),quantity REAL NOT NULL CHECK(quantity>0),PRIMARY KEY(product_id,ingredient_id));
            CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,location TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
            CREATE TABLE IF NOT EXISTS order_lines(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id),product_id TEXT NOT NULL REFERENCES products(id),quantity INTEGER NOT NULL CHECK(quantity>0),price REAL NOT NULL,area TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS idx_order_lines_order ON order_lines(order_id);
            CREATE TABLE IF NOT EXISTS users(username TEXT PRIMARY KEY,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','cashier','kitchen','bar')));
            CREATE TABLE IF NOT EXISTS audit_logs(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,details TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
            ''')
            if 'status' not in {row['name'] for row in db.execute('PRAGMA table_info(order_lines)')}:
                db.execute("ALTER TABLE order_lines ADD COLUMN status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','preparing','ready'))")
            db.execute('CREATE INDEX IF NOT EXISTS idx_order_lines_area_status ON order_lines(area,status)')
            db.executemany('INSERT OR IGNORE INTO ingredients VALUES(?,?,?,?,?,?)', INGREDIENTS)
            db.executemany('INSERT OR IGNORE INTO products VALUES(?,?,?,?)', PRODUCTS)
            db.executemany('INSERT OR IGNORE INTO recipes VALUES(?,?,?)', [(p,'INS-'+i,q) for p,recipe in RECIPES.items() for i,q in recipe.items()])
            migrate(db)
            migrate_cash(db)
            migrate_replenishment(db)
            migrate_operations(db)

    def inventory(self):
        with self.connect() as db:
            return [dict(row) for row in db.execute('SELECT *, stock < minimum AS low FROM ingredients ORDER BY id')]

    def products(self):
        with self.connect() as db:
            products = [dict(row) for row in db.execute('SELECT * FROM products ORDER BY id')]
            for product in products:
                product['cost'] = float(sum((Decimal(str(row['quantity'])) * Decimal(str(row['cost'])) for row in db.execute('SELECT r.quantity,i.cost FROM recipes r JOIN ingredients i ON i.id=r.ingredient_id WHERE r.product_id=?', (product['id'],))), Decimal(0)))
                product['margin'] = money(Decimal(str(product['price'])) - Decimal(str(product['cost'])))
            return products

    def order_lines(self):
        with self.connect() as db:
            rows = [dict(row) for row in db.execute("SELECT l.*,p.name,o.location,o.created_at,o.creator,o.cancelled, (o.cancelled=0 AND o.reservation_snapshot=1 AND NOT EXISTS(SELECT 1 FROM order_lines x WHERE x.order_id=o.id AND x.status!='pending')) AS cancellable FROM order_lines l JOIN orders o ON o.id=l.order_id JOIN products p ON p.id=l.product_id ORDER BY l.id DESC")]
            for row in rows:
                row['cancelled'] = bool(row['cancelled'])
                row['cancellable'] = bool(row['cancellable'])
                row.update(self._payment_fields(db, row['order_id']))
            return rows

    @staticmethod
    def audit(db, actor, action, target, details):
        db.execute('INSERT INTO audit_logs(actor,action,target,details) VALUES(?,?,?,?)', (actor, action, str(target), json.dumps(details, ensure_ascii=False)))

    def update_cost(self, ingredient_id, cost, actor='system'):
        if isinstance(cost, bool) or not isinstance(cost, (int,float,Decimal)) or not math.isfinite(cost) or not 0 <= cost < 1000000:
            raise ValueError('Invalid cost')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            before = db.execute('SELECT cost FROM ingredients WHERE id=?', (ingredient_id,)).fetchone()
            if not before:
                raise ValueError('Unknown ingredient')
            db.execute('UPDATE ingredients SET cost=? WHERE id=?', (float(cost),ingredient_id))
            self.audit(db, actor, 'ingredient_cost', ingredient_id, {'before': before['cost'], 'after': float(cost)})

    def place_order(self, location, items, actor='system', request_id=None, return_result=False, payment_method=None, role='admin'):
        if not isinstance(location,str) or not location.strip() or len(location)>80 or not isinstance(items,dict) or not items or len(items)>50:
            raise ValueError('Invalid order')
        if any(not isinstance(q,int) or isinstance(q,bool) or not 0 < q <= 1000 for q in items.values()):
            raise ValueError('Invalid quantity')
        if request_id is not None and (not isinstance(request_id,str) or not request_id.strip() or len(request_id)>128):
            raise ValueError('Invalid request ID')
        if payment_method is not None and payment_method not in ('cash', 'qr'):
            raise ValueError('Invalid payment method')
        intent = {'location': location, 'items': items}
        # Absent payment keeps the exact V2 hash, including already persisted keys.
        if payment_method is not None:
            intent['payment_method'] = payment_method
        request_hash = hashlib.sha256(json.dumps(intent,sort_keys=True,separators=(',',':')).encode()).hexdigest()
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            if request_id is not None:
                previous = db.execute('SELECT id,request_hash FROM orders WHERE creator=? AND request_id=?',(actor,request_id)).fetchone()
                if previous:
                    if previous['request_hash'] != request_hash:
                        raise Conflict('Request ID already used with different order')
                    return (previous['id'],True) if return_result else previous['id']
            session_id = self._open_cash(db, actor, role) if payment_method is not None else None
            consumption = Counter()
            lines = []
            for product_id, quantity in items.items():
                product = db.execute('SELECT * FROM products WHERE id=?',(product_id,)).fetchone()
                if not product:
                    raise ValueError('Unknown product')
                lines.append((product_id, quantity, product['price'], product['area']))
                for recipe in db.execute('SELECT ingredient_id,quantity FROM recipes WHERE product_id=?',(product_id,)):
                    consumption[recipe['ingredient_id']] += recipe['quantity'] * quantity
                if location == 'Para llevar' and product['area'] == 'Cocina':
                    consumption['INS-13'] += quantity
            paid_centavos = None
            if payment_method is not None:
                total = sum((Decimal(str(line[2])) * line[1] for line in lines), Decimal(0))
                paid_centavos = centavos(int((total * 100).quantize(Decimal('1'), rounding=ROUND_HALF_UP)))
            for ingredient_id, amount in consumption.items():
                if db.execute('UPDATE ingredients SET stock=stock-? WHERE id=? AND stock>=?',(amount,ingredient_id,amount)).rowcount != 1:
                    raise InsufficientStock(ingredient_id)
            order_id = db.execute('INSERT INTO orders(location,creator,request_id,request_hash,reservation_snapshot) VALUES(?,?,?,?,1)',(location,actor,request_id,request_hash)).lastrowid
            for ingredient_id, amount in consumption.items():
                db.execute('INSERT INTO order_consumption VALUES(?,?,?)',(order_id,ingredient_id,amount))
                db.execute("INSERT INTO movements(ingredient_id,kind,quantity,reason,actor,order_id) VALUES(?,'order',?,'Order reservation',?,?)",(ingredient_id,-amount,actor,order_id))
            db.executemany('INSERT INTO order_lines(order_id,product_id,quantity,price,area) VALUES(?,?,?,?,?)', [(order_id,*line) for line in lines])
            if payment_method is not None:
                db.execute('INSERT INTO order_payments(order_id,session_id,method,amount_centavos,actor) VALUES(?,?,?,?,?)', (order_id, session_id, payment_method, paid_centavos, actor))
                self.audit(db, actor, 'order_paid', order_id, {'session_id': session_id, 'method': payment_method, 'amount_centavos': paid_centavos})
            self.audit(db, actor, 'order_created', order_id, {'location': location, 'items': items})
            return (order_id,False) if return_result else order_id

    def update_status(self, line_id, status, actor, area=None):
        if status not in ('pending', 'preparing', 'ready'):
            raise ValueError('Invalid status')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT l.area,l.status,o.cancelled FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE l.id=?', (line_id,)).fetchone()
            if not row:
                raise LookupError('Unknown line')
            if area is not None and row['area'] != area:
                raise PermissionError('Wrong station')
            if row['cancelled']:
                raise ValueError('Cancelled order')
            steps = {'pending': 'preparing', 'preparing': 'ready'}
            if steps.get(row['status']) != status:
                raise ValueError('Invalid transition')
            db.execute('UPDATE order_lines SET status=? WHERE id=?', (status,line_id))
            self.audit(db, actor, 'line_status', line_id, {'before': row['status'], 'after': status})

    def dashboard(self):
        with self.connect() as db:
            totals = db.execute('SELECT COALESCE(SUM(quantity*price),0) AS sales,COALESCE(SUM(quantity),0) AS items_sold FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE o.cancelled=0').fetchone()
            return {'sales': money(totals['sales']), 'items_sold': totals['items_sold'], 'orders': db.execute('SELECT COUNT(*) FROM orders WHERE cancelled=0').fetchone()[0], 'low_stock': db.execute('SELECT COUNT(*) FROM ingredients WHERE stock<minimum').fetchone()[0]}
