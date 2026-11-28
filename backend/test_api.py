import json
import hashlib
from concurrent.futures import ThreadPoolExecutor
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
import jwt
from fastapi.testclient import TestClient

from api import create_app


class ApiTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / 'api.db'
        self.env = patch.dict(os.environ, {'JWT_SECRET':'test-secret-' * 4, 'DEMO_PASSWORD':'Testing-local-password', 'GROQ_API_KEY':''})
        self.env.start()
        self.app = create_app(self.path)
        self.client = TestClient(self.app)
        self.headers = {}

    def tearDown(self):
        self.client.close()
        self.env.stop()
        self.tmp.cleanup()

    def auth(self, role='admin'):
        if role not in self.headers:
            result = self.client.post('/api/auth/login', json={'username':role,'password':'Testing-local-password'})
            self.assertEqual(result.status_code, 200, result.text)
            self.assertEqual(result.json()['user']['role'], role)
            self.headers[role] = {'Authorization':'Bearer ' + result.json()['access_token']}
        return self.headers[role]

    def order(self, items=None, location='Mesa 1', role='cashier'):
        return self.client.post('/api/orders', json={'location':location,'items':items or {'PROD-01':1,'PROD-04':1}}, headers=self.auth(role))

    def test_baseline_language_preserves_numbers_and_requires_review(self):
        spanish = self.client.get('/api/recommendation/baseline', headers=self.auth()).json()
        english_response = self.client.get('/api/recommendation/baseline?language=en', headers=self.auth())
        self.assertEqual(english_response.status_code, 200)
        english = english_response.json()
        self.assertIn('Traditional rule', english['summary'])
        self.assertEqual(english['products'], spanish['products'])
        self.assertTrue(english['requires_review'])
        self.assertEqual(self.client.get('/api/recommendation/baseline?language=invalid', headers=self.auth()).status_code, 422)

    def test_rejections_preserve_complete_logical_database(self):
        headers = self.auth()
        def digest():
            with self.app.state.store.connect() as db:
                tables = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
                data = {name: [tuple(row) for row in db.execute('SELECT * FROM "' + name.replace('"', '""') + '" ORDER BY rowid')] for name in tables}
            return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
        before = digest()
        cases = [
            ('POST', '/api/orders', {'location':'Mesa 1', 'items':{'PROD-01':1, 'PROD-04':8}}, 409),
            ('POST', '/api/orders', {'location':'Mesa 1', 'items':{'PROD-99':1}}, 400),
            ('POST', '/api/orders', {'location':'Mesa 1', 'items':{'PROD-01':True}}, 422),
            ('PATCH', '/api/inventory/INS-01/cost', {'cost':-1}, 422),
        ]
        for method, url, body, status in cases:
            with self.subTest(url=url, body=body):
                self.assertEqual(self.client.request(method, url, json=body, headers=headers).status_code, status)
                self.assertEqual(digest(), before)
        token = jwt.encode({'sub':'cashier','role':'admin','iat':1,'exp':9999999999,'iss':'silpancheria-local','aud':'silpancheria-ui'}, os.environ['JWT_SECRET'], algorithm='HS256')
        self.assertEqual(self.client.get('/api/inventory', headers={'Authorization':'Bearer '+token}).status_code, 403)
        self.assertEqual(digest(), before)

    def test_concurrent_public_orders_and_station_transitions(self):
        headers = self.auth('cashier')
        def buy(_):
            return self.client.post('/api/orders', json={'location':'Mesa 1', 'items':{'PROD-04':1}}, headers=headers).status_code
        with ThreadPoolExecutor(max_workers=10) as pool:
            statuses = list(pool.map(buy, range(20)))
        self.assertEqual(statuses.count(201), 7)
        self.assertEqual(statuses.count(409), 13)
        lines = self.client.get('/api/orders', headers=self.auth('bar')).json()
        self.assertEqual(len(lines), 7)
        before = self.app.state.store.inventory()
        url = '/api/orders/lines/' + str(lines[0]['id'])
        bar_headers = self.auth('bar')
        def transition(_):
            return self.client.patch(url, json={'status':'preparing'}, headers=bar_headers).status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(transition, range(2))), [200, 409])
        self.assertEqual(self.app.state.store.inventory(), before)

    def test_authentication_and_roles(self):
        self.assertEqual(self.client.get('/api/health').json(), {'status':'ok'})
        self.assertEqual(self.client.get('/api/products').status_code, 401)
        self.assertEqual(self.client.get('/api/products',headers={'Authorization':'Bearer forged'}).status_code, 401)
        forged = jwt.encode({'sub':'admin','iat':1,'exp':9999999999,'iss':'silpancheria-local','aud':'silpancheria-ui'}, 'wrong-secret-'*4, algorithm='HS256')
        self.assertEqual(self.client.get('/api/products',headers={'Authorization':'Bearer '+forged}).status_code, 401)
        expired = jwt.encode({'sub':'admin','iat':1,'exp':2,'iss':'silpancheria-local','aud':'silpancheria-ui'}, os.environ['JWT_SECRET'], algorithm='HS256')
        self.assertEqual(self.client.get('/api/products',headers={'Authorization':'Bearer '+expired}).status_code, 401)
        self.assertEqual(self.client.post('/api/auth/login',json={'username':'admin','password':'wrong'}).status_code,401)
        for role in ('cashier','kitchen','bar'):
            with self.subTest(role=role):
                for endpoint in ('inventory','dashboard','recommendation/baseline'):
                    self.assertEqual(self.client.get('/api/'+endpoint,headers=self.auth(role)).status_code,403)
                self.assertEqual(self.client.patch('/api/inventory/INS-01/cost',json={'cost':0.056},headers=self.auth(role)).status_code,403)
                self.assertEqual(self.client.post('/api/recommendation/groq',json={},headers=self.auth(role)).status_code,403)
        self.assertEqual(self.order(role='kitchen').status_code,403)
        self.assertEqual(self.order(role='bar').status_code,403)
        self.assertEqual(self.order(role='admin').status_code,201)

    def test_official_flow_dashboard_and_persistence(self):
        cases = [('Mesa 3',{'PROD-01':6,'PROD-04':4}),('Para llevar',{'PROD-01':4,'PROD-03':4,'PROD-05':2}),('Mesa 1',{'PROD-03':2,'PROD-04':2,'PROD-05':2})]
        for location,items in cases:
            self.assertEqual(self.order(items,location).status_code,201)
        stock = {i['id']:i for i in self.client.get('/api/inventory',headers=self.auth()).json()}
        self.assertEqual(stock['INS-01']['stock'],440)
        self.assertEqual(stock['INS-11']['stock'],500)
        self.assertEqual(stock['INS-13']['stock'],92)
        self.assertTrue(stock['INS-01']['low'])
        totals = self.client.get('/api/dashboard',headers=self.auth()).json()
        self.assertEqual(totals,{'sales':504,'orders':3,'items_sold':26,'low_stock':2})
        kitchen = self.client.get('/api/orders',headers=self.auth('kitchen')).json()
        bar = self.client.get('/api/orders',headers=self.auth('bar')).json()
        self.assertEqual({x['area'] for x in kitchen},{'Cocina'})
        self.assertEqual({x['area'] for x in bar},{'Barra'})
        self.assertTrue(all(x['status']=='pending' for x in kitchen+bar))
        app = create_app(self.path)
        with TestClient(app) as second:
            self.assertEqual(second.get('/api/dashboard',headers=self.auth()).json(),totals)
            self.assertEqual(second.get('/api/inventory',headers=self.auth()).json(),list(stock.values()))

    def test_status_steps_station_scope_and_audit(self):
        self.assertEqual(self.order().status_code,201)
        lines = self.client.get('/api/orders',headers=self.auth()).json()
        kitchen = next(x for x in lines if x['area']=='Cocina')['id']
        bar = next(x for x in lines if x['area']=='Barra')['id']
        url = '/api/orders/lines/' + str(kitchen)
        self.assertEqual(self.client.patch(url,json={'status':'ready'},headers=self.auth('kitchen')).status_code,409)
        self.assertEqual(self.client.patch(url,json={'status':'preparing'},headers=self.auth('bar')).status_code,403)
        self.assertEqual(self.client.patch(url,json={'status':'preparing'},headers=self.auth('cashier')).status_code,403)
        for state in ('preparing','ready'):
            self.assertEqual(self.client.patch(url,json={'status':state},headers=self.auth('kitchen')).json(),{'id':kitchen,'status':state})
        self.assertEqual(self.client.patch(url,json={'status':'pending'},headers=self.auth()).status_code,409)
        self.assertEqual(self.client.patch('/api/orders/lines/'+str(bar),json={'status':'preparing'},headers=self.auth('bar')).status_code,200)
        self.assertEqual(self.client.patch('/api/orders/lines/999',json={'status':'preparing'},headers=self.auth()).status_code,404)
        with self.app.state.store.connect() as db:
            actions = [r[0] for r in db.execute('SELECT action FROM audit_logs')]
        self.assertEqual(actions.count('order_created'),1)
        self.assertEqual(actions.count('line_status'),3)

    def test_invalid_payloads_and_late_stock_failure_are_atomic(self):
        before = self.app.state.store.inventory()
        for body in ({'location':'Mesa 1','items':{'PROD-01':True}}, {'location':'Mesa 1','items':{'PROD-01':1.2}}, {'location':'Mesa 1','items':{'PROD-01':0}}, {'location':'Mesa 1','items':{}}, {'location':'invalid','items':{'PROD-01':1}}, {'location':'Mesa 1','items':{'PROD-01':1},'extra':1}):
            self.assertEqual(self.client.post('/api/orders',json=body,headers=self.auth()).status_code,422)
        self.assertEqual(self.order({'PROD-99':1}).status_code,400)
        self.assertEqual(self.order({'PROD-01':1,'PROD-04':8}).status_code,409)
        self.assertEqual(self.app.state.store.inventory(), before)
        self.assertEqual(self.app.state.store.order_lines(), [])
        with self.app.state.store.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM audit_logs').fetchone()[0],0)

    def test_price_effects_and_baseline_do_not_change_sales_price(self):
        before = self.client.get('/api/products',headers=self.auth()).json()
        result = self.client.patch('/api/inventory/INS-01/cost',json={'cost':0.056},headers=self.auth())
        self.assertEqual(result.json(),{'id':'INS-01','cost':0.056})
        after = self.client.get('/api/products',headers=self.auth()).json()
        self.assertEqual([x['price'] for x in before],[x['price'] for x in after])
        self.assertEqual(after[0]['cost'],12.52)
        self.assertEqual(after[2]['cost'],10.43)
        self.assertAlmostEqual(self.app.state.store.products()[2]['cost'],10.425)
        advice = self.client.get('/api/recommendation/baseline',headers=self.auth()).json()
        self.assertEqual(advice['source'],'rules')
        self.assertTrue(advice['requires_review'])
        self.assertGreater(advice['products'][0]['suggested_price'],28)
        self.assertIn('9.545',' '.join(advice['actions']))
        self.assertEqual(self.client.patch('/api/inventory/INS-01/cost',json={'cost':True},headers=self.auth()).status_code,422)
        self.assertEqual(self.client.patch('/api/inventory/INS-01/cost',json={'cost':'0.056'},headers=self.auth()).status_code,422)
        self.assertEqual(self.client.patch('/api/inventory/INS-01/cost',json={'cost':-1},headers=self.auth()).status_code,422)
        self.assertEqual(self.client.patch('/api/inventory/no/cost',json={'cost':1},headers=self.auth()).status_code,404)
        with self.app.state.store.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM audit_logs WHERE action='ingredient_cost'").fetchone()[0],1)

    def test_groq_missing_valid_malformed_and_failure_are_advisory(self):
        endpoint='/api/recommendation/groq'
        self.assertEqual(self.client.post(endpoint,json={'language':'es'},headers=self.auth()).status_code,503)
        before=self.app.state.store.inventory()
        with patch.dict(os.environ,{'GROQ_API_KEY':'test-only-not-live'}), patch('api.httpx.Client') as mocked:
            response=mocked.return_value.__enter__.return_value.post.return_value
            response.json.return_value={'choices':[{'message':{'content':json.dumps({'summary':'Revisar carne','actions':['Comparar proveedores.']})}}]}
            good=self.client.post(endpoint,json={'language':'es'},headers=self.auth())
            self.assertEqual(good.status_code,200,good.text)
            self.assertEqual(good.json(),{'source':'groq','summary':'Revisar carne','actions':['Comparar proveedores.'],'requires_review':True})
            call=mocked.return_value.__enter__.return_value.post.call_args
            self.assertEqual(call.args[0],'https://api.groq.com/openai/v1/chat/completions')
            body=call.kwargs['json']
            context=json.loads(body['messages'][1]['content'])
            self.assertEqual(set(context),{'products','inventory'})
            self.assertNotIn('password',json.dumps(context))
            self.assertNotIn('users',json.dumps(context))
            self.assertTrue(body['response_format']['json_schema']['strict'])
            for content in ('not json',json.dumps({'summary':'x','actions':[]}),json.dumps({'summary':'x','actions':['x'],'execute':'DELETE'})):
                response.json.return_value={'choices':[{'message':{'content':content}}]}
                self.assertEqual(self.client.post(endpoint,json={},headers=self.auth()).status_code,503)
            mocked.return_value.__enter__.return_value.post.side_effect=httpx.ConnectTimeout('provider failed')
            self.assertEqual(self.client.post(endpoint,json={},headers=self.auth()).status_code,503)
        self.assertEqual(self.app.state.store.inventory(),before)
        self.assertEqual(self.app.state.store.order_lines(),[])
        self.assertEqual(self.client.post(endpoint,json={'language':'other'},headers=self.auth()).status_code,422)

    def test_rate_limits_and_cors(self):
        for _ in range(10):
            self.assertEqual(self.client.post('/api/auth/login',json={'username':'unknown','password':'wrong'}).status_code,401)
        limited=self.client.post('/api/auth/login',json={'username':'admin','password':'Testing-local-password'})
        self.assertEqual(limited.status_code,429)
        self.assertIn('Retry-After',limited.headers)
        for origin,allowed in [('http://localhost:5173',True),('https://hostile.example',False)]:
            response=self.client.options('/api/products',headers={'Origin':origin,'Access-Control-Request-Method':'GET'})
            self.assertEqual('access-control-allow-origin' in response.headers,allowed)

    def test_ai_rate_limit_and_required_environment(self):
        headers = self.auth()
        for _ in range(6):
            self.assertEqual(self.client.post('/api/recommendation/groq',json={},headers=headers).status_code,503)
        self.assertEqual(self.client.post('/api/recommendation/groq',json={},headers=headers).status_code,429)
        for name in ('JWT_SECRET','DEMO_PASSWORD'):
            with self.subTest(name=name), patch.dict(os.environ,{name:''}), self.assertRaises(RuntimeError):
                create_app(Path(self.tmp.name) / 'never-created.db')
        self.assertFalse((Path(self.tmp.name) / 'never-created.db').exists())


if __name__ == '__main__':
    unittest.main()
