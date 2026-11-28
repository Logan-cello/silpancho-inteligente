"""Role-scoped ingredient coordination, not purchasing or inventory receipt."""
from typing import Literal

from fastapi import Depends
from pydantic import Field

try:
    from .cash_api import Reason, invoke
except ImportError:
    from cash_api import Reason, invoke


class Replenishment(Reason):
    ingredient_id: str = Field(min_length=1, max_length=40)
    quantity: float = Field(gt=0, allow_inf_nan=False)
    station: Literal['kitchen', 'bar'] | None = None
    priority: Literal['normal', 'urgent']


class Resolution(Reason):
    status: Literal['in_progress', 'fulfilled', 'rejected']


def register_replenishment(app, store, roles):
    staff = roles('admin', 'kitchen', 'bar')

    @app.get('/api/replenishment/ingredients')
    def ingredients(user=Depends(staff)):
        return store.replenishment_ingredients()

    @app.get('/api/replenishment/requests')
    def requests(user=Depends(staff)):
        return store.replenishment_requests(None if user['role'] == 'admin' else user['role'])

    @app.post('/api/replenishment/requests', status_code=201)
    def create(payload: Replenishment, user=Depends(staff)):
        return invoke(store.replenishment_create, payload.ingredient_id, payload.quantity, payload.station, payload.priority, payload.reason, user['username'], user['role'])

    @app.post('/api/replenishment/requests/{request_id}/resolve')
    def resolve(request_id: int, payload: Resolution, user=Depends(roles('admin'))):
        return invoke(store.replenishment_resolve, request_id, payload.status, payload.reason, user['username'])
