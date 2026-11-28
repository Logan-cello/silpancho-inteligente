"""V2 public-interface regression tests. All databases live in OS temporary storage."""
import hashlib
from decimal import Decimal, ROUND_HALF_UP
import json
import os
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import httpx
import jwt
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from api import create_app


class V2Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / 'v2.db'
        self.env = patch.dict(os.environ, {'JWT_SECRET': 'test-secret-'*4, 'DEMO_PASSWORD': 'Testing-local-password', 'GROQ_API_KEY': ''})
        self.env.start()
        self.app = create_app(self.path)
        self.client = TestClient(self.app)
        self.headers = {}

    def tearDown(self):
        self.client.close()
        self.env.stop()
        self.tmp.cleanup()

    def auth(self, name='admin', password='Testing-local-password'):
        if name not in self.headers:
            response = self.client.post('/api/auth/login', json={'username': name, 'password': password})
            self.assertEqual(response.status_code, 200, response.text)
            self.headers[name] = {'Authorization': 'Bearer '+response.json()['access_token']}
        return self.headers[name]

    def call(self, method, path, body=None, role='admin'):
        return self.client.request(method, '/api/'+path, json=body, headers=self.auth(role))

    def digest(self, excluded=()):
        with self.app.state.store.connect() as db:
            names = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
            data = {name: [tuple(r) for r in db.execute('SELECT * FROM '+name+' ORDER BY rowid')] for name in names if name not in excluded}
        return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()

    def order(self, key='intent-one', items=None):
        return self.call('POST', 'orders', {'location':'Para llevar', 'items':items or {'PROD-03':1,'PROD-05':1}, 'request_id':key}, 'cashier')

    def test_movements_validation_cost_and_rejection_atomicity(self):
        opening = self.call('GET','movements')
        self.assertEqual(opening.status_code,200,opening.text)
        self.assertEqual(len(opening.json()),13)
        self.assertTrue(all(m['kind']=='opening' for m in opening.json()))
        result = self.call('POST','movements',{'ingredient_id':'INS-01','kind':'purchase','quantity':100,'reason':'Invoice 1','unit_cost':0.056})
        self.assertEqual(result.status_code,200,result.text)
        inventory = self.call('GET','inventory').json()
        self.assertEqual(inventory[0]['stock'],2600)
        self.assertEqual(inventory[0]['cost'],0.056)
        before = self.digest()
        for body, expected in [
            ({'ingredient_id':'INS-01','kind':'waste','quantity':99999,'reason':'Spoiled'},409),
            ({'ingredient_id':'INS-01','kind':'waste','quantity':1,'reason':'Spoiled','unit_cost':0.1},422),
            ({'ingredient_id':'INS-04','kind':'purchase','quantity':0.5,'reason':'Invoice'},400),
            ({'ingredient_id':'missing','kind':'purchase','quantity':1,'reason':'Invoice'},404),
            ({'ingredient_id':'INS-01','kind':'purchase','quantity':0,'reason':'Invoice'},422),
        ]:
            response = self.call('POST','movements',body)
            self.assertEqual(response.status_code,expected,response.text)
            self.assertEqual(self.digest(),before)
        self.assertEqual(self.call('GET','movements',role='cashier').status_code,403)
        self.assertEqual(self.call('POST','movements',{'ingredient_id':'INS-01','kind':'waste','quantity':100,'reason':'Spoiled'}).status_code,200)
        self.assertEqual(self.call('GET','inventory').json()[0]['stock'],2500)

    def test_idempotency_cancel_and_stock_snapshot(self):
        before = self.call('GET','inventory').json()
        first = self.order()
        self.assertEqual(first.status_code,201,first.text)
        retry = self.order()
        self.assertEqual(retry.status_code,200,retry.text)
        self.assertEqual(first.json()['id'],retry.json()['id'])
        self.assertFalse(first.json()['replayed'])
        self.assertTrue(retry.json()['replayed'])
        digest = self.digest()
        self.assertEqual(self.order(items={'PROD-05':2}).status_code,409)
        self.assertEqual(self.digest(),digest)
        oid = first.json()['id']
        lines = self.call('GET','orders',role='cashier').json()
        self.assertTrue(all(x['cancellable'] for x in lines))
        self.assertEqual(self.call('POST',f'orders/{oid}/cancel',{'reason':'Customer changed mind'},'cashier').status_code,200)
        self.assertEqual(self.call('GET','inventory').json(),before)
        self.assertEqual(self.call('GET','dashboard').json()['sales'],0)
        self.assertEqual(self.call('GET','orders',role='kitchen').json(),[])
        self.assertTrue(all(x['cancelled'] and not x['cancellable'] for x in self.call('GET','orders').json()))
        digest = self.digest()
        self.assertEqual(self.call('POST',f'orders/{oid}/cancel',{'reason':'Again'},'cashier').status_code,409)
        self.assertEqual(self.call('PATCH',f"orders/lines/{lines[0]['id']}",{'status':'preparing'}).status_code,409)
        self.assertEqual(self.digest(),digest)
        self.assertEqual(self.order().status_code,200)  # Replay never reopens a cancelled order.

    def test_concurrent_idempotency_and_cancel_transition_race(self):
        self.auth('cashier')
        with ThreadPoolExecutor(max_workers=6) as pool:
            responses = list(pool.map(lambda _: self.order(),range(6)))
        self.assertEqual(sorted(r.status_code for r in responses),[200]*5+[201])
        self.assertEqual(len({r.json()['id'] for r in responses}),1)
        oid = responses[0].json()['id']
        line = self.call('GET','orders').json()[0]
        self.auth()
        def cancel():
            return self.call('POST',f'orders/{oid}/cancel',{'reason':'Cancel'})
        def prepare():
            return self.call('PATCH',f"orders/lines/{line['id']}",{'status':'preparing'})
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = [f.result() for f in [pool.submit(cancel),pool.submit(prepare)]]
        self.assertEqual(sorted(r.status_code for r in results),[200,409])
        with self.app.state.store.connect() as db:
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_users_password_revocation_and_sensitive_backup(self):
        body = {'username':'alice','password':'Individual-password-1','role':'cashier'}
        created = self.call('POST','users',body)
        self.assertEqual(created.status_code,201,created.text)
        self.assertEqual(self.call('POST','users',body).status_code,409)
        alice = self.auth('alice','Individual-password-1')
        self.assertEqual(self.call('GET','users',role='cashier').status_code,403)
        self.assertEqual(self.client.get('/api/backup',headers=alice).status_code,403)
        first = self.order().json()['id']
        self.assertEqual(self.client.post(f'/api/orders/{first}/cancel',json={'reason':'Other owner'},headers=alice).status_code,403)
        before = self.digest()
        wrong = self.client.post('/api/auth/password',json={'current_password':'wrong','new_password':'Changed-password-1'},headers=alice)
        self.assertEqual(wrong.status_code,403)
        self.assertEqual(self.digest(),before)
        changed = self.client.post('/api/auth/password',json={'current_password':'Individual-password-1','new_password':'Changed-password-1'},headers=alice)
        self.assertEqual(changed.status_code,200,changed.text)
        self.assertEqual(self.client.get('/api/products',headers=alice).status_code,401)
        self.headers.pop('alice')
        fresh = self.auth('alice','Changed-password-1')
        self.assertEqual(self.call('POST','users/alice/password',{'password':'Admin-rotated-password'}).status_code,200)
        self.assertEqual(self.client.get('/api/products',headers=fresh).status_code,401)
        backup = self.call('GET','backup')
        self.assertEqual(backup.status_code,200,backup.text)
        self.assertEqual(backup.headers['cache-control'],'no-store')
        self.assertIn('el-valle-backup.sqlite3',backup.headers['content-disposition'])
        out = Path(self.tmp.name)/'backup.db'
        out.write_bytes(backup.content)
        with closing(sqlite3.connect(out)) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0],'ok')
            self.assertEqual(db.execute('SELECT COUNT(*) FROM orders').fetchone()[0],1)
        self.assertTrue(all(set(u)=={'username','role'} for u in self.call('GET','users').json()))

    def test_evaluations_unavailable_success_same_context_and_review(self):
        before = self.digest(excluded=('evaluations',))
        missing = self.call('POST','evaluations',{'language':'en'})
        self.assertEqual(missing.status_code,201,missing.text)
        self.assertEqual(missing.json()['status'],'unavailable')
        self.assertIsNone(missing.json()['advice'])
        self.assertEqual(self.digest(excluded=('evaluations',)),before)
        with patch.dict(os.environ,{'GROQ_API_KEY':'mock-only'}), patch('api.httpx.Client') as mocked:
            response = mocked.return_value.__enter__.return_value.post.return_value
            response.json.return_value = {'choices':[{'message':{'content':json.dumps({'summary':'Review costs','actions':['Compare suppliers.']})}}]}
            success = self.call('POST','evaluations',{'language':'en'})
            self.assertEqual(success.status_code,201,success.text)
            record = success.json()
            self.assertEqual(record['status'],'success')
            context = json.loads(mocked.return_value.__enter__.return_value.post.call_args.kwargs['json']['messages'][1]['content'])
            self.assertEqual(hashlib.sha256(json.dumps(context,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest(),record['context_hash'])
            self.assertEqual(record['baseline']['products'][0]['cost'],round(context['products'][0]['cost'],2))
            self.assertNotIn('username',json.dumps(context))
            response.json.return_value = {'choices':[{'message':{'content':'not-json'}}]}
            self.assertEqual(self.call('POST','evaluations',{'language':'es'}).json()['status'],'unavailable')
        self.assertEqual(self.digest(excluded=('evaluations',)),before)
        review = {'decision':'accepted','rating':4,'notes':'Human assessment only.'}
        self.assertEqual(self.call('POST',f"evaluations/{record['id']}/review",review).status_code,200)
        digest = self.digest()
        self.assertEqual(self.call('POST',f"evaluations/{record['id']}/review",review).status_code,409)
        self.assertEqual(self.call('POST',f"evaluations/{missing.json()['id']}/review",review).status_code,409)
        self.assertEqual(self.digest(),digest)
        metrics = self.call('GET','evaluations/metrics').json()
        self.assertEqual({k:metrics[k] for k in ('attempts','successes','unavailable','reviewed','accepted','rejected')},{'attempts':3,'successes':1,'unavailable':2,'reviewed':1,'accepted':1,'rejected':0})
        self.assertEqual(metrics['acceptance_rate'],100)
        self.assertGreaterEqual(metrics['average_latency_ms'],0)
        self.assertEqual(self.call('GET','evaluations',role='cashier').status_code,403)
        self.assertEqual(len(self.call('GET','evaluations').json()),3)



    def test_comparison_snapshot_survives_concurrent_cost_change_and_provider_failure(self):
        initial = self.app.state.store.products()
        with patch.dict(os.environ,{'GROQ_API_KEY':'mock-only'}), patch('api.httpx.Client') as mocked:
            response = mocked.return_value.__enter__.return_value.post.return_value
            response.json.return_value = {'choices':[{'message':{'content':json.dumps({'summary':'Review only','actions':['No automatic action.']})}}]}
            captured = {}
            def concurrent_update(*args,**kwargs):
                captured.update(json.loads(kwargs['json']['messages'][1]['content']))
                self.app.state.store.update_cost('INS-01',.099,'concurrent-admin')
                return response
            mocked.return_value.__enter__.return_value.post.side_effect = concurrent_update
            result = self.call('POST','evaluations',{'language':'es'}).json()
            self.assertEqual(result['status'],'success')
            for baseline, sent, old in zip(result['baseline']['products'],captured['products'],initial):
                self.assertEqual(sent['cost'],old['cost'])
                self.assertEqual(baseline['cost'],float(Decimal(str(old['cost'])).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)))
            self.assertNotEqual(self.app.state.store.products()[0]['cost'],initial[0]['cost'])
            before = self.digest(excluded=('evaluations',))
            mocked.return_value.__enter__.return_value.post.side_effect = httpx.ConnectTimeout('mock unavailable')
            failed = self.call('POST','evaluations',{'language':'en'}).json()
            self.assertEqual(failed['status'],'unavailable')
            self.assertIsNone(failed['advice'])
            self.assertEqual(self.digest(excluded=('evaluations',)),before)
        self.assertEqual(self.call('GET','evaluations/metrics').json()['reviewed'],0)

    def test_failed_idempotency_keys_and_actor_isolation(self):
        before = self.digest()
        failed = self.order('retry-after-stock',{'PROD-04':8})
        self.assertEqual(failed.status_code,409)
        self.assertEqual(self.digest(),before)
        self.assertEqual(self.order('retry-after-stock',{'PROD-04':1}).status_code,201)
        body = {'location':'Para llevar','items':{'PROD-05':1},'request_id':'same-key'}
        first = self.call('POST','orders',body,'cashier')
        second = self.call('POST','orders',body,'admin')
        self.assertEqual(first.status_code,201)
        self.assertEqual(second.status_code,201)
        self.assertNotEqual(first.json()['id'],second.json()['id'])
        self.assertEqual(self.call('POST','orders',body,'admin').status_code,200)

    def test_snapshot_is_immutable_and_parallel_cancellation_restores_once(self):
        before = self.call('GET','inventory').json()
        oid = self.order().json()['id']
        # Recipe edits after reservation cannot influence the restoration amount.
        with self.app.state.store.connect() as db:
            db.execute("UPDATE recipes SET quantity=quantity+1 WHERE product_id='PROD-03'")
        self.auth()
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: self.call('POST',f'orders/{oid}/cancel',{'reason':'Duplicate cancel'}),range(4)))
        self.assertEqual(sorted(r.status_code for r in results),[200,409,409,409])
        self.assertEqual(self.call('GET','inventory').json(),before)
        with self.app.state.store.connect() as db:
            count = db.execute("SELECT COUNT(*) FROM movements WHERE order_id=? AND kind='cancellation'",(oid,)).fetchone()[0]
            reserved = db.execute('SELECT COUNT(*) FROM order_consumption WHERE order_id=?',(oid,)).fetchone()[0]
        self.assertEqual(count,reserved)

    def test_legacy_tokens_are_accepted_only_until_first_rotation(self):
        token = jwt.encode({'sub':'cashier','iat':1,'exp':9999999999,'iss':'silpancheria-local','aud':'silpancheria-ui'},os.environ['JWT_SECRET'],algorithm='HS256')
        headers = {'Authorization':'Bearer '+token}
        self.assertEqual(self.client.get('/api/products',headers=headers).status_code,200)
        self.assertEqual(self.call('POST','users/cashier/password',{'password':'Individual-password-2'}).status_code,200)
        self.assertEqual(self.client.get('/api/products',headers=headers).status_code,401)
        self.headers.pop('cashier',None)
        fresh = self.auth('cashier','Individual-password-2')
        self.assertEqual(self.client.get('/api/products',headers=fresh).status_code,200)

    def test_empty_metrics_and_validation_and_rbac_are_nonmutating(self):
        metrics = self.call('GET','evaluations/metrics').json()
        self.assertEqual(metrics,{'attempts':0,'successes':0,'unavailable':0,'reviewed':0,'accepted':0,'rejected':0,'average_latency_ms':None,'acceptance_rate':None})
        before = self.digest()
        cases = [
            ('POST','users',{'username':'unsafe user','password':'Valid-password-1','role':'cashier'},422,'admin'),
            ('POST','users',{'username':'alice','password':'short','role':'cashier'},422,'admin'),
            ('POST','users',{'username':'alice','password':'Valid-password-1','role':'cashier'},403,'bar'),
            ('POST','evaluations',{'language':'xx'},422,'admin'),
            ('POST','evaluations',{'language':'en'},403,'cashier'),
            ('POST','evaluations/1/review',{'decision':'accepted','rating':True,'notes':''},422,'admin'),
            ('GET','backup',None,403,'kitchen'),
            ('GET','movements?limit=101',None,422,'admin'),
            ('POST','movements',{'ingredient_id':'INS-01','kind':'waste','quantity':1,'reason':'Waste','unit_cost':None},422,'admin'),
        ]
        for method,path,body,expected,role in cases:
            response = self.call(method,path,body,role)
            self.assertEqual(response.status_code,expected,response.text)
            self.assertIsInstance(response.json()['detail'],str)
            self.assertEqual(self.digest(),before)


class MigrationTest(unittest.TestCase):
    def test_actual_79ec82b_fixture_preserves_every_v1_value_and_initializes_once(self):
        from core import Store
        from v2_store import Conflict
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'legacy.db'
            fixture = Path(__file__).parent/'fixtures'/'v1_baseline.sql'
            with closing(sqlite3.connect(path)) as db:
                db.executescript(fixture.read_text(encoding='utf-8'))
                names = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
                original = {}
                columns = {}
                for name in names:
                    columns[name] = [r[1] for r in db.execute('PRAGMA table_info('+name+')')]
                    original[name] = db.execute('SELECT * FROM '+name+' ORDER BY rowid').fetchall()
            store = Store(path)
            store.initialize()
            with store.connect() as db:
                for name in names:
                    actual = [tuple(r) for r in db.execute('SELECT '+','.join(columns[name])+' FROM '+name+' ORDER BY rowid')]
                    self.assertEqual(actual,original[name],name)
                self.assertEqual(db.execute('SELECT password_hash,token_version FROM users').fetchone()[:],('preserve-this-existing-hash',0))
                self.assertEqual(db.execute('SELECT COUNT(*) FROM order_consumption').fetchone()[0],0)
                openings = [tuple(r) for r in db.execute('SELECT ingredient_id,quantity FROM movements ORDER BY ingredient_id')]
                current = [tuple(r) for r in db.execute('SELECT id,stock FROM ingredients ORDER BY id')]
                self.assertEqual(openings,current)
            self.assertFalse(store.order_lines()[0]['cancellable'])
            self.assertEqual(store.dashboard()['sales'],38)
            with self.assertRaises(Conflict):
                store.cancel_order(1,'Cannot infer old reservations','admin','admin')
            before = store.movements()
            store.initialize()
            self.assertEqual(store.movements(),before)
            self.assertEqual(store.inventory()[0]['stock'],2390)
            self.assertEqual(store.inventory()[0]['cost'],.056)


if __name__ == '__main__':
    unittest.main()
