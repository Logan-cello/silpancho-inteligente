"""V2 HTTP routes. Model advice is evidence, never executable authority."""
import hashlib
import json
import sqlite3
import time
from typing import Literal

from argon2.exceptions import VerificationError
from fastapi import Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

try:
    from .v2_store import Conflict
except ImportError:
    from v2_store import Conflict


class Payload(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class Reason(Payload):
    reason: str = Field(min_length=1,max_length=500,pattern=r'\S')


class Movement(Reason):
    ingredient_id: str = Field(min_length=1,max_length=40)
    kind: Literal['purchase','waste']
    quantity: float = Field(gt=0,allow_inf_nan=False)
    unit_cost: float | None = Field(default=None,ge=0,lt=1000000,allow_inf_nan=False)

    @model_validator(mode='after')
    def purchase_cost_only(self):
        if self.kind=='waste' and 'unit_cost' in self.model_fields_set:
            raise ValueError('Waste cannot include unit_cost')
        return self


class Evaluation(Payload):
    language: Literal['es','en'] = 'es'


class Review(Payload):
    decision: Literal['accepted','rejected']
    rating: StrictInt = Field(ge=1,le=5)
    notes: str = Field(max_length=2000)


class Password(Payload):
    password: str = Field(min_length=12,max_length=200)


class User(Password):
    username: str = Field(pattern=r'^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$')
    role: Literal['admin','cashier','kitchen','bar']


class ChangePassword(Payload):
    current_password: str = Field(min_length=1,max_length=200)
    new_password: str = Field(min_length=12,max_length=200)


def register_v2(app, store, current_user, roles, hasher, baseline, context_for, advice_for):
    admin = roles('admin')

    @app.get('/api/movements')
    def movements(limit: int = Query(default=100,ge=1,le=100), user=Depends(admin)):
        return store.movements(limit)

    @app.post('/api/movements')
    def move(payload: Movement,user=Depends(admin)):
        try:
            mid = store.move_inventory(payload.ingredient_id,payload.kind,payload.quantity,payload.reason,user['username'],payload.unit_cost)
        except LookupError:
            raise HTTPException(404,'Insumo no encontrado') from None
        except Conflict:
            raise HTTPException(409,'Inventario insuficiente; no se registró el movimiento') from None
        except ValueError:
            raise HTTPException(400,'Cantidad inválida; los insumos por unidad requieren enteros') from None
        return {'id':mid}

    @app.post('/api/orders/{order_id}/cancel')
    def cancel(order_id:int,payload:Reason,user=Depends(roles('admin','cashier'))):
        try:
            store.cancel_order(order_id,payload.reason,user['username'],user['role'])
        except LookupError:
            raise HTTPException(404,'Pedido no encontrado') from None
        except PermissionError:
            raise HTTPException(403,'Solo el cajero creador o administrador puede cancelar') from None
        except Conflict:
            raise HTTPException(409,'Solo pedidos V2 pendientes y no cancelados pueden cancelarse') from None
        return {'id':order_id,'cancelled':True}

    @app.get('/api/users')
    def users(user=Depends(admin)):
        with store.connect() as db:
            return [dict(r) for r in db.execute('SELECT username,role FROM users ORDER BY username')]

    @app.post('/api/users',status_code=201)
    def create_user(payload:User,user=Depends(admin)):
        password_hash = hasher.hash(payload.password)
        try:
            with store.connect() as db:
                db.execute('BEGIN IMMEDIATE')
                db.execute('INSERT INTO users(username,password_hash,role) VALUES(?,?,?)',(payload.username,password_hash,payload.role))
                store.audit(db,user['username'],'user_created',payload.username,{'role':payload.role})
        except sqlite3.IntegrityError:
            raise HTTPException(409,'El usuario ya existe') from None
        return {'username':payload.username,'role':payload.role}

    @app.post('/api/users/{username}/password')
    def reset_password(username:str,payload:Password,user=Depends(admin)):
        password_hash = hasher.hash(payload.password)
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute('UPDATE users SET password_hash=?,token_version=token_version+1 WHERE username=?',(password_hash,username)).rowcount!=1:
                raise HTTPException(404,'Usuario no encontrado')
            store.audit(db,user['username'],'password_rotated',username,{})
        return {'username':username}

    @app.post('/api/auth/password')
    def change_password(payload:ChangePassword,user=Depends(current_user)):
        with store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT password_hash,token_version FROM users WHERE username=?',(user['username'],)).fetchone()
            try:
                valid = row and hasher.verify(row['password_hash'],payload.current_password)
            except VerificationError:
                valid = False
            if not valid:
                raise HTTPException(403,'Contraseña actual incorrecta')
            # A concurrent rotation cannot make an already revoked token valid again.
            if row['token_version'] != user['token_version']:
                raise HTTPException(401,'Sesión inválida o vencida')
            db.execute('UPDATE users SET password_hash=?,token_version=token_version+1 WHERE username=?',(hasher.hash(payload.new_password),user['username']))
            store.audit(db,user['username'],'password_changed',user['username'],{})
        return {'changed':True}

    @app.get('/api/backup')
    def backup(user=Depends(admin)):
        return Response(content=store.backup_bytes(),media_type='application/octet-stream',headers={'Content-Disposition':'attachment; filename="el-valle-backup.sqlite3"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})

    @app.post('/api/evaluations',status_code=201)
    def evaluate(payload:Evaluation,user=Depends(admin)):
        app.state.limiter.check(('evaluations',user['username']),6)
        started = time.perf_counter()
        products, inventory = store.business_snapshot()
        context = context_for(products,inventory)
        context_hash = hashlib.sha256(json.dumps(context,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
        traditional = baseline(payload.language,products,inventory)
        try:
            result = advice_for(payload.language,context)
            advice = {key:result[key] for key in ('summary','actions')}
        except HTTPException as error:
            if error.status_code != 503:
                raise
            advice = None
        latency = (time.perf_counter()-started)*1000
        eid = store.save_evaluation(payload.language,context_hash,context,traditional,advice,latency)
        return store.evaluations(eid)

    @app.get('/api/evaluations')
    def evaluations(user=Depends(admin)):
        return store.evaluations()

    @app.get('/api/evaluations/metrics')
    def metrics(user=Depends(admin)):
        return store.evaluation_metrics()

    @app.post('/api/evaluations/{evaluation_id}/review')
    def review(evaluation_id:int,payload:Review,user=Depends(admin)):
        try:
            store.review_evaluation(evaluation_id,payload.decision,payload.rating,payload.notes,user['username'])
        except LookupError:
            raise HTTPException(404,'Evaluación no encontrada') from None
        except Conflict:
            raise HTTPException(409,'Solo una evaluación exitosa y pendiente puede revisarse una vez') from None
        return {'id':evaluation_id,**payload.model_dump(),'reviewed_by':user['username']}
