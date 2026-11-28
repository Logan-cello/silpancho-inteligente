"""Independent asset custody, incident approvals and local operating reports."""
from datetime import date, datetime, time, timedelta, timezone
import hashlib
import json
import math

try:
    from .cash_store import reason_text
    from .v2_store import Conflict
except ImportError:
    from cash_store import reason_text
    from v2_store import Conflict


MAX_COUNT = 1000000000
LOCAL_ZONE = timezone(timedelta(hours=-4), 'America/La_Paz')


def short_text(value, limit, label):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
        raise ValueError(f'{label} must contain 1 to {limit} characters')
    return value.strip()


def station_for(role, station):
    if role in ('kitchen', 'bar'):
        if station is not None and station != role:
            raise PermissionError('Wrong station')
        return role
    if role != 'admin':
        raise PermissionError('No station permission')
    if station not in ('kitchen', 'bar'):
        raise ValueError('Select a station')
    return station


def validate_ingredient(db, ingredient_id, quantity):
    if type(quantity) not in (int, float) or not math.isfinite(quantity) or quantity <= 0:
        raise ValueError('Quantity must be positive and finite')
    ingredient = db.execute('SELECT * FROM ingredients WHERE id=?', (ingredient_id,)).fetchone()
    if ingredient is None:
        raise LookupError('Unknown ingredient')
    if ingredient['unit'] == 'unid' and not float(quantity).is_integer():
        raise ValueError('Whole units required')
    return ingredient


def migrate_operations(db):
    statements = [
        """CREATE TABLE IF NOT EXISTS incidents(
            id INTEGER PRIMARY KEY,ingredient_id TEXT NOT NULL REFERENCES ingredients(id),quantity REAL NOT NULL CHECK(quantity>0),
            kind TEXT NOT NULL CHECK(kind IN ('waste','damage')),station TEXT NOT NULL CHECK(station IN ('kitchen','bar')),
            priority TEXT NOT NULL CHECK(priority IN ('normal','urgent')),reason TEXT NOT NULL,actor TEXT NOT NULL,
            order_line_id INTEGER REFERENCES order_lines(id),status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
            stock_effect TEXT CHECK(stock_effect IN ('none','deduct_unreserved')),resolution_reason TEXT,resolved_by TEXT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,resolved_at TEXT)""",
        'CREATE INDEX IF NOT EXISTS idx_incident_station ON incidents(station,id DESC)',
        """CREATE TABLE IF NOT EXISTS assets(
            id INTEGER PRIMARY KEY,name TEXT NOT NULL,category TEXT NOT NULL CHECK(category IN ('equipment','uniform','utensil')),unit TEXT NOT NULL,
            available INTEGER NOT NULL DEFAULT 0 CHECK(typeof(available)='integer' AND available BETWEEN 0 AND 1000000000),
            issued INTEGER NOT NULL DEFAULT 0 CHECK(typeof(issued)='integer' AND issued BETWEEN 0 AND 1000000000),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""",
        """CREATE TABLE IF NOT EXISTS asset_movements(
            id INTEGER PRIMARY KEY,asset_id INTEGER NOT NULL REFERENCES assets(id),kind TEXT NOT NULL CHECK(kind IN ('receive','issue','return','write_off')),
            quantity INTEGER NOT NULL CHECK(typeof(quantity)='integer' AND quantity BETWEEN 1 AND 1000000000),reason TEXT NOT NULL,
            holder TEXT,actor TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            request_id TEXT NOT NULL,request_hash TEXT NOT NULL,UNIQUE(actor,request_id))""",
        'CREATE INDEX IF NOT EXISTS idx_asset_movements ON asset_movements(asset_id,id DESC)',
        """CREATE TABLE IF NOT EXISTS asset_maintenance(
            id INTEGER PRIMARY KEY,asset_id INTEGER NOT NULL REFERENCES assets(id),
            status TEXT NOT NULL CHECK(status IN ('scheduled','in_progress','completed')),
            notes TEXT NOT NULL,actor TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""",
        'CREATE INDEX IF NOT EXISTS idx_asset_maintenance ON asset_maintenance(asset_id,id DESC)',
    ]
    for statement in statements:
        db.execute(statement)


class OperationsStore:
    @staticmethod
    def _asset(db, asset_id):
        row = db.execute('SELECT * FROM assets WHERE id=?', (asset_id,)).fetchone()
        if row is None:
            raise LookupError('Unknown asset')
        return dict(row)

    def assets(self):
        with self.connect() as db:
            return [dict(r) for r in db.execute('SELECT * FROM assets ORDER BY id DESC')]

    def asset_create(self, name, category, unit, actor):
        name, unit = short_text(name, 120, 'Name'), short_text(unit, 30, 'Unit')
        if category not in ('equipment', 'uniform', 'utensil'):
            raise ValueError('Invalid asset category')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            aid = db.execute('INSERT INTO assets(name,category,unit) VALUES(?,?,?)', (name, category, unit)).lastrowid
            self.audit(db, actor, 'asset_created', aid, {'name': name, 'category': category, 'unit': unit})
            return self._asset(db, aid)

    def asset_movements(self, asset_id):
        with self.connect() as db:
            self._asset(db, asset_id)
            return [dict(r) for r in db.execute('SELECT id,asset_id,kind,quantity,reason,holder,actor,created_at FROM asset_movements WHERE asset_id=? ORDER BY id DESC', (asset_id,))]

    def asset_move(self, asset_id, kind, quantity, reason, holder, request_id, actor):
        reason = reason_text(reason)
        request_id = short_text(request_id, 128, 'Request ID')
        if type(quantity) is not int or not 1 <= quantity <= MAX_COUNT:
            raise ValueError('Whole positive counts required')
        if kind not in ('receive', 'issue', 'return', 'write_off'):
            raise ValueError('Invalid asset movement')
        holder = short_text(holder, 120, 'Holder') if holder is not None else None
        if kind in ('issue', 'return') and holder is None:
            raise ValueError('A named holder is required')
        intent = {'asset_id': asset_id, 'kind': kind, 'quantity': quantity, 'reason': reason, 'holder': holder}
        digest = hashlib.sha256(json.dumps(intent, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            asset = self._asset(db, asset_id)
            previous = db.execute('SELECT request_hash FROM asset_movements WHERE actor=? AND request_id=?', (actor, request_id)).fetchone()
            if previous:
                if previous['request_hash'] != digest:
                    raise Conflict('Request ID already used with a different asset movement')
                return asset
            available, issued = asset['available'], asset['issued']
            if kind == 'receive':
                available += quantity
            elif kind == 'issue':
                available -= quantity
                issued += quantity
            elif kind == 'return':
                held = db.execute("SELECT COALESCE(SUM(CASE WHEN kind='issue' THEN quantity WHEN kind='return' THEN -quantity ELSE 0 END),0) FROM asset_movements WHERE asset_id=? AND holder=?", (asset_id, holder)).fetchone()[0]
                if held < quantity:
                    raise Conflict('Holder does not have enough outstanding units')
                issued -= quantity
                available += quantity
            else:
                available -= quantity
            if min(available, issued) < 0:
                raise Conflict('Insufficient available asset units')
            if max(available, issued, available + issued) > MAX_COUNT:
                raise Conflict('Asset count limit exceeded')
            db.execute('UPDATE assets SET available=?,issued=? WHERE id=?', (available, issued, asset_id))
            mid = db.execute('INSERT INTO asset_movements(asset_id,kind,quantity,reason,holder,actor,request_id,request_hash) VALUES(?,?,?,?,?,?,?,?)', (asset_id, kind, quantity, reason, holder, actor, request_id, digest)).lastrowid
            self.audit(db, actor, 'asset_movement', mid, intent)
            return self._asset(db, asset_id)

    def asset_maintenance(self, asset_id):
        with self.connect() as db:
            self._asset(db, asset_id)
            return [dict(r) for r in db.execute('SELECT * FROM asset_maintenance WHERE asset_id=? ORDER BY id DESC', (asset_id,))]

    def asset_maintenance_add(self, asset_id, status, notes, actor):
        notes = reason_text(notes)
        if status not in ('scheduled', 'in_progress', 'completed'):
            raise ValueError('Invalid maintenance status')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            self._asset(db, asset_id)
            mid = db.execute('INSERT INTO asset_maintenance(asset_id,status,notes,actor) VALUES(?,?,?,?)', (asset_id, status, notes, actor)).lastrowid
            self.audit(db, actor, 'asset_maintenance', mid, {'asset_id': asset_id, 'status': status, 'notes': notes})
            return dict(db.execute('SELECT * FROM asset_maintenance WHERE id=?', (mid,)).fetchone())

    @staticmethod
    def _incident(db, incident_id):
        row = db.execute('SELECT n.*,i.name,i.unit FROM incidents n JOIN ingredients i ON i.id=n.ingredient_id WHERE n.id=?', (incident_id,)).fetchone()
        if row is None:
            raise LookupError('Unknown incident')
        return dict(row)

    def incidents(self, station=None):
        with self.connect() as db:
            clause, args = ('WHERE n.station=?', (station,)) if station else ('', ())
            return [dict(r) for r in db.execute('SELECT n.*,i.name,i.unit FROM incidents n JOIN ingredients i ON i.id=n.ingredient_id ' + clause + ' ORDER BY n.id DESC LIMIT 100', args)]

    def incident_create(self, ingredient_id, quantity, kind, station, priority, reason, order_line_id, actor, role):
        reason, station = reason_text(reason), station_for(role, station)
        if kind not in ('waste', 'damage') or priority not in ('normal', 'urgent'):
            raise ValueError('Invalid incident kind or priority')
        if order_line_id is not None and (type(order_line_id) is not int or order_line_id <= 0):
            raise ValueError('Invalid order line')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            validate_ingredient(db, ingredient_id, quantity)
            if order_line_id is not None:
                line = db.execute('SELECT l.area,o.cancelled FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE l.id=?', (order_line_id,)).fetchone()
                if line is None:
                    raise LookupError('Unknown order line')
                if line['area'] != {'kitchen': 'Cocina', 'bar': 'Barra'}[station]:
                    raise PermissionError('Order line belongs to another station')
                if line['cancelled']:
                    raise Conflict('Cannot link a cancelled order')
            iid = db.execute('INSERT INTO incidents(ingredient_id,quantity,kind,station,priority,reason,order_line_id,actor) VALUES(?,?,?,?,?,?,?,?)', (ingredient_id, quantity, kind, station, priority, reason, order_line_id, actor)).lastrowid
            self.audit(db, actor, 'incident_created', iid, {'ingredient_id': ingredient_id, 'quantity': quantity, 'station': station, 'order_line_id': order_line_id})
            return self._incident(db, iid)

    def incident_resolve(self, incident_id, decision, reason, stock_effect, actor):
        reason = reason_text(reason)
        if decision not in ('approved', 'rejected') or stock_effect not in (None, 'none', 'deduct_unreserved'):
            raise ValueError('Invalid incident resolution')
        if decision == 'approved' and stock_effect is None:
            raise ValueError('Explicitly select the stock effect')
        if decision == 'rejected':
            if stock_effect == 'deduct_unreserved':
                raise ValueError('Rejection cannot deduct inventory')
            stock_effect = 'none'
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            incident = self._incident(db, incident_id)
            if incident['status'] != 'pending':
                raise Conflict('Incident already resolved')
            if incident['order_line_id'] is not None and stock_effect != 'none':
                raise ValueError('Order-linked losses cannot deduct reserved ingredients again')
            if stock_effect == 'deduct_unreserved':
                if db.execute('UPDATE ingredients SET stock=stock-? WHERE id=? AND stock>=?', (incident['quantity'], incident['ingredient_id'], incident['quantity'])).rowcount != 1:
                    raise Conflict('Insufficient unreserved stock')
                db.execute("INSERT INTO movements(ingredient_id,kind,quantity,reason,actor) VALUES(?,'waste',?,?,?)", (incident['ingredient_id'], -incident['quantity'], f"Incident #{incident_id}: {reason}", actor))
            db.execute('UPDATE incidents SET status=?,stock_effect=?,resolution_reason=?,resolved_by=?,resolved_at=CURRENT_TIMESTAMP WHERE id=?', (decision, stock_effect, reason, actor, incident_id))
            self.audit(db, actor, 'incident_resolved', incident_id, {'decision': decision, 'stock_effect': stock_effect, 'reason': reason})
            return self._incident(db, incident_id)

    def operations_summary(self, selected_date, actor, role):
        if selected_date is None:
            local_date = datetime.now(LOCAL_ZONE).date()
        else:
            try:
                local_date = date.fromisoformat(selected_date)
            except (ValueError, TypeError):
                raise ValueError('Date must be YYYY-MM-DD') from None
            if local_date.isoformat() != selected_date:
                raise ValueError('Date must be YYYY-MM-DD')
        start = datetime.combine(local_date, time()) + timedelta(hours=4)
        end = start + timedelta(days=1)
        bounds = (start.strftime('%Y-%m-%d %H:%M:%S'), end.strftime('%Y-%m-%d %H:%M:%S'))
        admin = role == 'admin'
        result = {'date': local_date.isoformat(), 'scope': 'all' if admin else 'own'}
        with self.connect() as db:
            db.execute('BEGIN')

            def aggregate(table, expression, timestamp, owner, extra=''):
                where = f'datetime({timestamp})>=? AND datetime({timestamp})<?'
                args = bounds
                if not admin:
                    where += f' AND {owner}=?'
                    args += (actor,)
                if extra:
                    where += ' AND ' + extra
                return db.execute(f'SELECT {expression} FROM {table} WHERE {where}', args).fetchone()[0]

            result['orders'] = aggregate('orders', 'COUNT(*)', 'created_at', 'creator')
            result['cancelled_orders'] = aggregate('orders', 'COUNT(*)', 'created_at', 'creator', 'cancelled=1')
            result['unrecorded_orders'] = aggregate('orders o', 'COUNT(*)', 'o.created_at', 'o.creator', 'NOT EXISTS(SELECT 1 FROM order_payments p WHERE p.order_id=o.id)')
            for method in ('cash', 'qr'):
                for table, suffix in (('order_payments', 'collected'), ('order_refunds', 'refunded')):
                    result[f'{method}_{suffix}_centavos'] = aggregate(table, 'COALESCE(SUM(amount_centavos),0)', 'created_at', 'actor', f"method='{method}'")
                result[f'{method}_net_centavos'] = result[f'{method}_collected_centavos'] - result[f'{method}_refunded_centavos']
            result['sessions_opened'] = aggregate('cash_sessions', 'COUNT(*)', 'opened_at', 'opened_by')
            result['sessions_closed'] = aggregate('cash_sessions', 'COUNT(*)', 'closed_at', 'closed_by')
            result['closing_difference_centavos'] = aggregate('cash_sessions', 'COALESCE(SUM(difference_centavos),0)', 'closed_at', 'closed_by')
            for kind in ('expense', 'withdrawal'):
                result[kind + '_centavos'] = aggregate('cash_movements', 'COALESCE(SUM(amount_centavos),0)', 'created_at', 'actor', f"kind='{kind}'") if admin else None
            result['pending_requests'] = db.execute("SELECT COUNT(*) FROM replenishment_requests WHERE status IN ('pending','in_progress')").fetchone()[0] if admin else None
            result['pending_incidents'] = db.execute("SELECT COUNT(*) FROM incidents WHERE status='pending'").fetchone()[0] if admin else None
            result['maintenance_pending'] = db.execute("SELECT COUNT(*) FROM asset_maintenance m WHERE m.id=(SELECT MAX(x.id) FROM asset_maintenance x WHERE x.asset_id=m.asset_id) AND m.status IN ('scheduled','in_progress')").fetchone()[0] if admin else None
        return result
