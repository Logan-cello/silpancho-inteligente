"""Station-scoped coordination requests, deliberately independent of inventory."""
import math

try:
    from .cash_store import reason_text
    from .v2_store import Conflict
except ImportError:
    from cash_store import reason_text
    from v2_store import Conflict


def migrate_replenishment(db):
    db.execute("""CREATE TABLE IF NOT EXISTS replenishment_requests(
        id INTEGER PRIMARY KEY, ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
        quantity REAL NOT NULL CHECK(quantity>0), station TEXT NOT NULL CHECK(station IN ('kitchen','bar')),
        priority TEXT NOT NULL CHECK(priority IN ('normal','urgent')), reason TEXT NOT NULL, actor TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','in_progress','fulfilled','rejected')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        resolution_reason TEXT, resolved_by TEXT)""")
    db.execute('CREATE INDEX IF NOT EXISTS idx_replenishment_station ON replenishment_requests(station,id DESC)')


class ReplenishmentStore:
    def replenishment_ingredients(self):
        with self.connect() as db:
            return [dict(r) for r in db.execute('SELECT id,name,unit FROM ingredients ORDER BY id')]

    @staticmethod
    def _replenishment(db, request_id):
        row = db.execute('SELECT r.*,i.name,i.unit FROM replenishment_requests r JOIN ingredients i ON i.id=r.ingredient_id WHERE r.id=?', (request_id,)).fetchone()
        if row is None:
            raise LookupError('Unknown replenishment request')
        return dict(row)

    def replenishment_requests(self, station=None):
        with self.connect() as db:
            clause, parameters = ('WHERE r.station=?', (station,)) if station else ('', ())
            return [dict(r) for r in db.execute('SELECT r.*,i.name,i.unit FROM replenishment_requests r JOIN ingredients i ON i.id=r.ingredient_id ' + clause + ' ORDER BY r.id DESC LIMIT 100', parameters)]

    def replenishment_create(self, ingredient_id, quantity, station, priority, reason, actor, role):
        reason = reason_text(reason)
        if type(quantity) not in (int, float) or not math.isfinite(quantity) or quantity <= 0:
            raise ValueError('Quantity must be positive and finite')
        if role in ('kitchen', 'bar'):
            if station is not None and station != role:
                raise PermissionError('Wrong station')
            station = role
        elif role != 'admin':
            raise PermissionError('No replenishment permission')
        if station not in ('kitchen', 'bar') or priority not in ('normal', 'urgent'):
            raise ValueError('Station and priority are required')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            ingredient = db.execute('SELECT unit FROM ingredients WHERE id=?', (ingredient_id,)).fetchone()
            if ingredient is None:
                raise LookupError('Unknown ingredient')
            if ingredient['unit'] == 'unid' and not float(quantity).is_integer():
                raise ValueError('Whole units required')
            rid = db.execute('INSERT INTO replenishment_requests(ingredient_id,quantity,station,priority,reason,actor) VALUES(?,?,?,?,?,?)', (ingredient_id, quantity, station, priority, reason, actor)).lastrowid
            self.audit(db, actor, 'replenishment_created', rid, {'ingredient_id': ingredient_id, 'quantity': quantity, 'station': station, 'priority': priority, 'reason': reason})
            return self._replenishment(db, rid)

    def replenishment_resolve(self, request_id, status, reason, actor):
        reason = reason_text(reason)
        if status not in ('in_progress', 'fulfilled', 'rejected'):
            raise ValueError('Invalid replenishment status')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            before = self._replenishment(db, request_id)
            transitions = {'pending': ('in_progress', 'fulfilled', 'rejected'), 'in_progress': ('fulfilled', 'rejected')}
            if status not in transitions.get(before['status'], ()):
                raise Conflict('Invalid replenishment transition')
            db.execute('UPDATE replenishment_requests SET status=?,resolution_reason=?,resolved_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=?', (status, reason, actor, request_id))
            self.audit(db, actor, 'replenishment_resolved', request_id, {'before': before['status'], 'after': status, 'reason': reason})
            return self._replenishment(db, request_id)
