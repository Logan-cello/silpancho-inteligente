"""Integer-centavo journals and serialized cash-session lifecycle.

Receipts belong to the selling session; refunds belong to the currently open
session. Closing freezes a report, never a bank balance or a stock adjustment.
"""
import hashlib
import json

try:
    from .v2_store import Conflict
except ImportError:
    from v2_store import Conflict


MAX_CENTAVOS = 100000000000


def centavos(value, positive=False):
    if type(value) is not int or not (1 if positive else 0) <= value <= MAX_CENTAVOS:
        raise ValueError('Invalid integer centavos')
    return value


def reason_text(value):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 500:
        raise ValueError('A reason of 1 to 500 characters is required')
    return value.strip()


def migrate_cash(db):
    statements = [
        """CREATE TABLE IF NOT EXISTS cash_sessions(
            id INTEGER PRIMARY KEY, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
            opened_by TEXT NOT NULL, opened_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            opening_centavos INTEGER NOT NULL CHECK(typeof(opening_centavos)='integer' AND opening_centavos BETWEEN 0 AND 100000000000),
            opening_reason TEXT NOT NULL, closed_by TEXT, closed_at TEXT,
            counted_centavos INTEGER, difference_centavos INTEGER, closing_reason TEXT, report_json TEXT)""",
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_one_open ON cash_sessions(status) WHERE status='open'",
        """CREATE TABLE IF NOT EXISTS cash_movements(
            id INTEGER PRIMARY KEY, session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
            kind TEXT NOT NULL CHECK(kind IN ('income','expense','withdrawal')),
            amount_centavos INTEGER NOT NULL CHECK(typeof(amount_centavos)='integer' AND amount_centavos BETWEEN 1 AND 100000000000),
            reason TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            request_id TEXT NOT NULL, request_hash TEXT NOT NULL, UNIQUE(actor,request_id))""",
        """CREATE TABLE IF NOT EXISTS order_payments(
            order_id INTEGER PRIMARY KEY REFERENCES orders(id), session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
            method TEXT NOT NULL CHECK(method IN ('cash','qr')),
            amount_centavos INTEGER NOT NULL CHECK(typeof(amount_centavos)='integer' AND amount_centavos BETWEEN 0 AND 100000000000),
            actor TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""",
        """CREATE TABLE IF NOT EXISTS order_refunds(
            order_id INTEGER PRIMARY KEY REFERENCES order_payments(order_id), session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
            amount_centavos INTEGER NOT NULL CHECK(typeof(amount_centavos)='integer' AND amount_centavos BETWEEN 1 AND 100000000000),
            method TEXT NOT NULL CHECK(method IN ('cash','qr')), reason TEXT NOT NULL,
            actor TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""",
        'CREATE INDEX IF NOT EXISTS idx_cash_movement_session ON cash_movements(session_id)',
        'CREATE INDEX IF NOT EXISTS idx_payment_session ON order_payments(session_id)',
        'CREATE INDEX IF NOT EXISTS idx_refund_session ON order_refunds(session_id)',
    ]
    for statement in statements:
        db.execute(statement)


class CashStore:
    @staticmethod
    def _payment_fields(db, order_id):
        payment = db.execute('SELECT p.*,r.order_id AS refunded FROM order_payments p LEFT JOIN order_refunds r ON r.order_id=p.order_id WHERE p.order_id=?', (order_id,)).fetchone()
        if payment is None:
            return {'payment_status': 'unrecorded', 'payment_method': None, 'paid_centavos': 0, 'cash_session_id': None}
        return {'payment_status': 'refunded' if payment['refunded'] is not None else 'paid',
                'payment_method': payment['method'], 'paid_centavos': payment['amount_centavos'],
                'cash_session_id': payment['session_id']}

    def order_payment(self, order_id):
        with self.connect() as db:
            return self._payment_fields(db, order_id)

    @staticmethod
    def _open_cash(db, actor=None, role='admin'):
        row = db.execute("SELECT id,opened_by FROM cash_sessions WHERE status='open'").fetchone()
        if row is None:
            raise Conflict('Open a cash session first')
        if role != 'admin' and row['opened_by'] != actor:
            raise PermissionError('This cash session is not yours')
        return row['id']

    @staticmethod
    def _cash_authorize(report, actor, role):
        if role != 'admin' and report['opened_by'] != actor:
            raise PermissionError('This cash session is not yours')

    @staticmethod
    def _cash_report(db, session_id):
        row = db.execute('SELECT * FROM cash_sessions WHERE id=?', (session_id,)).fetchone()
        if row is None:
            raise LookupError('Unknown cash session')
        if row['report_json'] is not None:
            return json.loads(row['report_json'])
        result = {k: row[k] for k in row.keys() if k != 'report_json'}
        receipts = {r['method']: r['amount'] for r in db.execute('SELECT method,SUM(amount_centavos) AS amount FROM order_payments WHERE session_id=? GROUP BY method', (session_id,))}
        refunds = {r['method']: r['amount'] for r in db.execute('SELECT method,SUM(amount_centavos) AS amount FROM order_refunds WHERE session_id=? GROUP BY method', (session_id,))}
        totals = {r['kind']: r['amount'] for r in db.execute('SELECT kind,SUM(amount_centavos) AS amount FROM cash_movements WHERE session_id=? GROUP BY kind', (session_id,))}
        for method in ('cash', 'qr'):
            result[method + '_collected_centavos'] = receipts.get(method, 0)
            result[method + '_refunded_centavos'] = refunds.get(method, 0)
            result[method + '_net_centavos'] = receipts.get(method, 0) - refunds.get(method, 0)
        for kind in ('income', 'expense', 'withdrawal'):
            result[kind + '_centavos'] = totals.get(kind, 0)
        result['expected_cash_centavos'] = (row['opening_centavos'] + result['cash_net_centavos']
                                            + totals.get('income', 0) - totals.get('expense', 0) - totals.get('withdrawal', 0))
        result['movements'] = [dict(r) for r in db.execute('SELECT id,kind,amount_centavos,reason,actor,created_at FROM cash_movements WHERE session_id=? ORDER BY id', (session_id,))]
        return result

    def cash_current(self, actor=None, role='admin'):
        with self.connect() as db:
            db.execute('BEGIN')
            row = db.execute("SELECT id FROM cash_sessions WHERE status='open' AND (?='admin' OR opened_by=?)", (role, actor)).fetchone()
            return self._cash_report(db, row['id']) if row else None

    def cash_sessions(self, session_id=None, actor=None, role='admin'):
        with self.connect() as db:
            db.execute('BEGIN')
            if session_id is not None:
                report = self._cash_report(db, session_id)
                self._cash_authorize(report, actor, role)
                return report
            return [self._cash_report(db, r['id']) for r in db.execute("SELECT id FROM cash_sessions WHERE ?='admin' OR opened_by=? ORDER BY id DESC LIMIT 100", (role, actor)).fetchall()]

    def cash_open(self, opening_centavos, reason, actor):
        amount, reason = centavos(opening_centavos), reason_text(reason)
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute("SELECT 1 FROM cash_sessions WHERE status='open'").fetchone():
                raise Conflict('A cash session is already open')
            sid = db.execute('INSERT INTO cash_sessions(opened_by,opening_centavos,opening_reason) VALUES(?,?,?)', (actor, amount, reason)).lastrowid
            self.audit(db, actor, 'cash_opened', sid, {'opening_centavos': amount, 'reason': reason})
            return self._cash_report(db, sid)

    def cash_move(self, session_id, kind, amount_centavos, reason, actor, request_id, role='admin'):
        amount, reason = centavos(amount_centavos, positive=True), reason_text(reason)
        if kind not in ('income', 'expense', 'withdrawal'):
            raise ValueError('Invalid cash movement kind')
        if role != 'admin' and kind != 'income':
            raise PermissionError('Only administrators can record expenses or withdrawals')
        if not isinstance(request_id, str) or not request_id.strip() or len(request_id) > 128:
            raise ValueError('Invalid request ID')
        intent = {'session_id': session_id, 'kind': kind, 'amount_centavos': amount, 'reason': reason}
        digest = hashlib.sha256(json.dumps(intent, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            report = self._cash_report(db, session_id)
            self._cash_authorize(report, actor, role)
            previous = db.execute('SELECT session_id,request_hash FROM cash_movements WHERE actor=? AND request_id=?', (actor, request_id)).fetchone()
            if previous:
                if previous['request_hash'] != digest:
                    raise Conflict('Request ID already used with a different movement')
                return self._cash_report(db, previous['session_id'])
            if report['status'] != 'open':
                raise Conflict('Closed cash sessions are immutable')
            if kind != 'income' and amount > report['expected_cash_centavos']:
                raise Conflict('Insufficient physical cash')
            mid = db.execute('INSERT INTO cash_movements(session_id,kind,amount_centavos,reason,actor,request_id,request_hash) VALUES(?,?,?,?,?,?,?)', (session_id, kind, amount, reason, actor, request_id, digest)).lastrowid
            self.audit(db, actor, 'cash_movement', mid, intent)
            return self._cash_report(db, session_id)

    def cash_close(self, session_id, counted_centavos, reason, actor, role='admin'):
        counted, reason = centavos(counted_centavos), reason_text(reason)
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            report = self._cash_report(db, session_id)
            self._cash_authorize(report, actor, role)
            if report['status'] != 'open':
                raise Conflict('Cash session is already closed')
            difference = counted - report['expected_cash_centavos']
            db.execute("UPDATE cash_sessions SET status='closed',closed_by=?,closed_at=CURRENT_TIMESTAMP,counted_centavos=?,difference_centavos=?,closing_reason=? WHERE id=?", (actor, counted, difference, reason, session_id))
            # Store precisely the same response that future history reads return.
            report = self._cash_report(db, session_id)
            db.execute('UPDATE cash_sessions SET report_json=? WHERE id=?', (json.dumps(report, sort_keys=True), session_id))
            self.audit(db, actor, 'cash_closed', session_id, {'counted_centavos': counted, 'difference_centavos': difference, 'reason': reason})
            return report

    def refund_order(self, order_id, reason, actor):
        reason = reason_text(reason)
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            if not db.execute('SELECT 1 FROM orders WHERE id=?', (order_id,)).fetchone():
                raise LookupError('Unknown order')
            payment = db.execute('SELECT * FROM order_payments WHERE order_id=?', (order_id,)).fetchone()
            if payment is None or payment['amount_centavos'] <= 0:
                raise Conflict('Order has no refundable recorded payment')
            if db.execute('SELECT 1 FROM order_refunds WHERE order_id=?', (order_id,)).fetchone():
                raise Conflict('Order has already been refunded')
            sid = self._open_cash(db)
            if payment['method'] == 'cash' and self._cash_report(db, sid)['expected_cash_centavos'] < payment['amount_centavos']:
                raise Conflict('Insufficient physical cash for refund')
            db.execute('INSERT INTO order_refunds(order_id,session_id,amount_centavos,method,reason,actor) VALUES(?,?,?,?,?,?)', (order_id, sid, payment['amount_centavos'], payment['method'], reason, actor))
            self.audit(db, actor, 'order_refunded', order_id, {'session_id': sid, 'method': payment['method'], 'amount_centavos': payment['amount_centavos'], 'reason': reason})
            return {'id': order_id, 'payment_status': 'refunded'}
