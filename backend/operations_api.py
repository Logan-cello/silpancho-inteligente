"""Admin custody/approval controls and explicitly scoped operating statistics."""
from typing import Literal

from fastapi import Depends
from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator

try:
    from .cash_api import Reason, invoke
except ImportError:
    from cash_api import Reason, invoke


class Payload(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class Asset(Payload):
    name: str = Field(min_length=1, max_length=120)
    category: Literal['equipment', 'uniform', 'utensil']
    unit: str = Field(min_length=1, max_length=30)

    @field_validator('name', 'unit', mode='before')
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value


class AssetMovement(Reason):
    kind: Literal['receive', 'issue', 'return', 'write_off']
    quantity: StrictInt = Field(gt=0, le=1000000000)
    holder: str | None = Field(default=None, min_length=1, max_length=120)
    request_id: str = Field(min_length=1, max_length=128, pattern=r'\S')

    @field_validator('holder', mode='before')
    @classmethod
    def trim_holder(cls, value):
        return value.strip() if isinstance(value, str) else value


class Maintenance(Payload):
    status: Literal['scheduled', 'in_progress', 'completed']
    notes: str = Field(min_length=1, max_length=500)

    @field_validator('notes', mode='before')
    @classmethod
    def trim_notes(cls, value):
        return value.strip() if isinstance(value, str) else value


class Incident(Reason):
    ingredient_id: str = Field(min_length=1, max_length=40)
    quantity: float = Field(gt=0, allow_inf_nan=False)
    kind: Literal['waste', 'damage']
    station: Literal['kitchen', 'bar'] | None = None
    priority: Literal['normal', 'urgent']
    order_line_id: StrictInt | None = Field(default=None, gt=0)


class Resolution(Reason):
    decision: Literal['approved', 'rejected']
    stock_effect: Literal['none', 'deduct_unreserved'] | None = None


def register_operations(app, store, roles):
    admin = roles('admin')
    staff = roles('admin', 'kitchen', 'bar')

    @app.get('/api/assets')
    def assets(user=Depends(admin)):
        return store.assets()

    @app.post('/api/assets', status_code=201)
    def asset(payload: Asset, user=Depends(admin)):
        return invoke(store.asset_create, payload.name, payload.category, payload.unit, user['username'])

    @app.get('/api/assets/{asset_id}/movements')
    def movements(asset_id: int, user=Depends(admin)):
        return invoke(store.asset_movements, asset_id)

    @app.post('/api/assets/{asset_id}/movements')
    def move(asset_id: int, payload: AssetMovement, user=Depends(admin)):
        return invoke(store.asset_move, asset_id, payload.kind, payload.quantity, payload.reason, payload.holder, payload.request_id, user['username'])

    @app.get('/api/assets/{asset_id}/maintenance')
    def maintenance(asset_id: int, user=Depends(admin)):
        return invoke(store.asset_maintenance, asset_id)

    @app.post('/api/assets/{asset_id}/maintenance', status_code=201)
    def maintenance_add(asset_id: int, payload: Maintenance, user=Depends(admin)):
        return invoke(store.asset_maintenance_add, asset_id, payload.status, payload.notes, user['username'])

    @app.get('/api/incidents')
    def incidents(user=Depends(staff)):
        return store.incidents(None if user['role'] == 'admin' else user['role'])

    @app.post('/api/incidents', status_code=201)
    def incident(payload: Incident, user=Depends(staff)):
        return invoke(store.incident_create, payload.ingredient_id, payload.quantity, payload.kind, payload.station, payload.priority, payload.reason, payload.order_line_id, user['username'], user['role'])

    @app.post('/api/incidents/{incident_id}/resolve')
    def incident_resolve(incident_id: int, payload: Resolution, user=Depends(admin)):
        return invoke(store.incident_resolve, incident_id, payload.decision, payload.reason, payload.stock_effect, user['username'])

    @app.get('/api/operations/summary')
    def summary(date: str | None = None, user=Depends(roles('admin', 'cashier'))):
        return invoke(store.operations_summary, date, user['username'], user['role'])
