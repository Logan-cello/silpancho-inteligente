"""Additive V2 schema and transactional inventory/evidence operations."""
import json
import math
import sqlite3
from decimal import Decimal


class Conflict(ValueError):
    """Valid input conflicts with the persisted state."""


def migrate(db):
    additions = {
        'users': [('token_version','INTEGER NOT NULL DEFAULT 0')],
        'orders': [('creator','TEXT'), ('request_id','TEXT'), ('request_hash','TEXT'),
                   ('cancelled','INTEGER NOT NULL DEFAULT 0'), ('reservation_snapshot','INTEGER NOT NULL DEFAULT 0')],
    }
    for table, columns in additions.items():
        existing = {r['name'] for r in db.execute('PRAGMA table_info('+table+')')}
        for name, declaration in columns:
            if name not in existing:
                db.execute(f'ALTER TABLE {table} ADD COLUMN {name} {declaration}')
    statements = [
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_order_request ON orders(creator,request_id) WHERE request_id IS NOT NULL',
        '''CREATE TABLE IF NOT EXISTS order_consumption(order_id INTEGER NOT NULL REFERENCES orders(id),ingredient_id TEXT NOT NULL REFERENCES ingredients(id),quantity REAL NOT NULL CHECK(quantity>0),PRIMARY KEY(order_id,ingredient_id))''',
        '''CREATE TABLE IF NOT EXISTS movements(id INTEGER PRIMARY KEY,ingredient_id TEXT NOT NULL REFERENCES ingredients(id),kind TEXT NOT NULL CHECK(kind IN ('opening','purchase','waste','order','cancellation')),quantity REAL NOT NULL,reason TEXT NOT NULL,actor TEXT NOT NULL,order_id INTEGER REFERENCES orders(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)''',
        'CREATE INDEX IF NOT EXISTS idx_movements_recent ON movements(id DESC)',
        'CREATE TABLE IF NOT EXISTS schema_metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL)',
        '''CREATE TABLE IF NOT EXISTS evaluations(id INTEGER PRIMARY KEY,status TEXT NOT NULL CHECK(status IN ('success','unavailable')),language TEXT NOT NULL,context_hash TEXT NOT NULL,context TEXT NOT NULL,baseline TEXT NOT NULL,advice TEXT,latency_ms REAL NOT NULL CHECK(latency_ms>=0),decision TEXT NOT NULL DEFAULT 'pending' CHECK(decision IN ('pending','accepted','rejected')),rating INTEGER,notes TEXT,reviewed_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)''',
    ]
    for statement in statements:
        db.execute(statement)
    if not db.execute("SELECT 1 FROM schema_metadata WHERE key='v2_opening'").fetchone():
        db.execute("INSERT INTO movements(ingredient_id,kind,quantity,reason,actor) SELECT id,'opening',stock,'Current stock at V2 migration','system' FROM ingredients")
        db.execute("INSERT INTO schema_metadata VALUES('v2_opening','1')")


class V2Store:
    def movements(self, limit=100):
        with self.connect() as db:
            return [dict(r) for r in db.execute('SELECT m.*,i.name FROM movements m JOIN ingredients i ON i.id=m.ingredient_id ORDER BY m.id DESC LIMIT ?', (limit,))]

    def move_inventory(self, ingredient_id, kind, quantity, reason, actor, unit_cost=None):
        if kind not in ('purchase','waste') or isinstance(quantity,bool) or not isinstance(quantity,(int,float)) or not math.isfinite(quantity) or quantity <= 0:
            raise ValueError('Invalid movement')
        if not isinstance(reason,str) or not reason.strip() or len(reason)>500:
            raise ValueError('Invalid reason')
        if unit_cost is not None and (kind != 'purchase' or isinstance(unit_cost,bool) or not isinstance(unit_cost,(int,float)) or not math.isfinite(unit_cost) or not 0 <= unit_cost < 1000000):
            raise ValueError('Invalid purchase cost')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            ingredient = db.execute('SELECT * FROM ingredients WHERE id=?',(ingredient_id,)).fetchone()
            if ingredient is None:
                raise LookupError('Unknown ingredient')
            if ingredient['unit']=='unid' and not float(quantity).is_integer():
                raise ValueError('Whole units required')
            signed = quantity if kind=='purchase' else -quantity
            stock = ingredient['stock'] + signed
            if not math.isfinite(stock) or stock < 0:
                raise Conflict('Insufficient stock')
            db.execute('UPDATE ingredients SET stock=? WHERE id=?',(stock,ingredient_id))
            if unit_cost is not None:
                db.execute('UPDATE ingredients SET cost=? WHERE id=?',(unit_cost,ingredient_id))
            mid = db.execute('INSERT INTO movements(ingredient_id,kind,quantity,reason,actor) VALUES(?,?,?,?,?)',(ingredient_id,kind,signed,reason.strip(),actor)).lastrowid
            self.audit(db,actor,'inventory_movement',mid,{'ingredient_id':ingredient_id,'kind':kind,'quantity':signed,'reason':reason.strip(),'unit_cost':unit_cost})
            return mid

    def cancel_order(self, order_id, reason, actor, role):
        if not isinstance(reason,str) or not reason.strip() or len(reason)>500:
            raise ValueError('Invalid reason')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            order = db.execute('SELECT * FROM orders WHERE id=?',(order_id,)).fetchone()
            if order is None:
                raise LookupError('Unknown order')
            if role != 'admin' and (role!='cashier' or order['creator']!=actor):
                raise PermissionError('Only the creating cashier or an administrator can cancel')
            if order['cancelled'] or not order['reservation_snapshot'] or db.execute("SELECT 1 FROM order_lines WHERE order_id=? AND status!='pending'",(order_id,)).fetchone():
                raise Conflict('Only pending V2 orders can be cancelled')
            reservations = db.execute('SELECT * FROM order_consumption WHERE order_id=?',(order_id,)).fetchall()
            if not reservations:
                raise Conflict('No reservation snapshot')
            for row in reservations:
                db.execute('UPDATE ingredients SET stock=stock+? WHERE id=?',(row['quantity'],row['ingredient_id']))
                db.execute("INSERT INTO movements(ingredient_id,kind,quantity,reason,actor,order_id) VALUES(?,'cancellation',?,?,?,?)",(row['ingredient_id'],row['quantity'],reason.strip(),actor,order_id))
            db.execute('UPDATE orders SET cancelled=1 WHERE id=?',(order_id,))
            self.audit(db,actor,'order_cancelled',order_id,{'reason':reason.strip()})

    def business_snapshot(self):
        """Read all business inputs through one SQLite read transaction."""
        with self.connect() as db:
            db.execute('BEGIN')
            inventory = [dict(r) for r in db.execute('SELECT *,stock<minimum AS low FROM ingredients ORDER BY id')]
            costs = {i['id']:Decimal(str(i['cost'])) for i in inventory}
            products = [dict(r) for r in db.execute('SELECT * FROM products ORDER BY id')]
            for product in products:
                product['cost'] = float(sum((Decimal(str(r['quantity']))*costs[r['ingredient_id']] for r in db.execute('SELECT ingredient_id,quantity FROM recipes WHERE product_id=?',(product['id'],))),Decimal(0)))
                # Local import avoids circular module initialization.
                try:
                    from .core import money
                except ImportError:
                    from core import money
                product['margin'] = money(Decimal(str(product['price']))-Decimal(str(product['cost'])))
            return products, inventory

    def save_evaluation(self, language, context_hash, context, baseline, advice, latency_ms):
        with self.connect() as db:
            return db.execute('INSERT INTO evaluations(status,language,context_hash,context,baseline,advice,latency_ms) VALUES(?,?,?,?,?,?,?)',('success' if advice else 'unavailable',language,context_hash,json.dumps(context,ensure_ascii=False),json.dumps(baseline,ensure_ascii=False),json.dumps(advice,ensure_ascii=False) if advice else None,latency_ms)).lastrowid

    @staticmethod
    def evaluation_record(row):
        result = dict(row)
        result.pop('context')
        for key in ('baseline','advice'):
            result[key] = json.loads(result[key]) if result[key] else None
        return result

    def evaluations(self, evaluation_id=None):
        with self.connect() as db:
            if evaluation_id is not None:
                row = db.execute('SELECT * FROM evaluations WHERE id=?',(evaluation_id,)).fetchone()
                return self.evaluation_record(row) if row else None
            return [self.evaluation_record(r) for r in db.execute('SELECT * FROM evaluations ORDER BY id DESC LIMIT 100')]

    def review_evaluation(self, evaluation_id, decision, rating, notes, actor):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT status,decision FROM evaluations WHERE id=?',(evaluation_id,)).fetchone()
            if not row:
                raise LookupError('Unknown evaluation')
            if row['status']!='success' or row['decision']!='pending':
                raise Conflict('Only successful pending evaluations can be reviewed once')
            db.execute('UPDATE evaluations SET decision=?,rating=?,notes=?,reviewed_by=? WHERE id=?',(decision,rating,notes,actor,evaluation_id))
            self.audit(db,actor,'evaluation_review',evaluation_id,{'decision':decision,'rating':rating})

    def evaluation_metrics(self):
        with self.connect() as db:
            row = db.execute("SELECT COUNT(*) AS attempts,SUM(status='success') AS successes,SUM(status='unavailable') AS unavailable,SUM(decision!='pending') AS reviewed,SUM(decision='accepted') AS accepted,SUM(decision='rejected') AS rejected,AVG(CASE WHEN status='success' THEN latency_ms END) AS average_latency_ms FROM evaluations").fetchone()
            result = dict(row)
            for key in ('successes','unavailable','reviewed','accepted','rejected'):
                result[key] = result[key] or 0
            result['acceptance_rate'] = 100*result['accepted']/result['reviewed'] if result['reviewed'] else None
            return result

    def backup_bytes(self):
        # SQLite online backup includes committed WAL contents and one consistent snapshot.
        with self.connect() as source:
            target = sqlite3.connect(':memory:')
            try:
                source.backup(target)
                return target.serialize()
            finally:
                target.close()
