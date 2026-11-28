"""Cash/report API, with explicit manual payment and refund confirmation."""
from typing import Literal

from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator

try:
    from .v2_store import Conflict
except ImportError:
    from v2_store import Conflict


class Reason(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    reason: str = Field(min_length=1, max_length=500, pattern=r'\S')

    @field_validator('reason', mode='before')
    @classmethod
    def trim_reason(cls, value):
        return value.strip() if isinstance(value, str) else value


class Opening(Reason):
    opening_centavos: StrictInt = Field(ge=0, le=100000000000)


class Closing(Reason):
    counted_centavos: StrictInt = Field(ge=0, le=100000000000)


class Movement(Reason):
    kind: Literal['income', 'expense', 'withdrawal']
    amount_centavos: StrictInt = Field(gt=0, le=100000000000)
    request_id: str = Field(min_length=1, max_length=128, pattern=r'\S')


def invoke(operation, *arguments):
    try:
        return operation(*arguments)
    except LookupError as error:
        raise HTTPException(404, str(error)) from None
    except PermissionError as error:
        raise HTTPException(403, str(error)) from None
    except Conflict as error:
        raise HTTPException(409, str(error)) from None
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


def register_cash(app, store, roles):
    cash_roles = roles('admin', 'cashier')

    @app.get('/api/cash/current')
    def current(user=Depends(cash_roles)):
        return store.cash_current(user['username'], user['role'])

    @app.get('/api/cash/sessions')
    def sessions(user=Depends(cash_roles)):
        return store.cash_sessions(None, user['username'], user['role'])

    @app.get('/api/cash/sessions/{session_id}')
    def session(session_id: int, user=Depends(cash_roles)):
        return invoke(store.cash_sessions, session_id, user['username'], user['role'])

    @app.post('/api/cash/sessions', status_code=201)
    def opening(payload: Opening, user=Depends(cash_roles)):
        return invoke(store.cash_open, payload.opening_centavos, payload.reason, user['username'])

    @app.post('/api/cash/sessions/{session_id}/movements')
    def movement(session_id: int, payload: Movement, user=Depends(cash_roles)):
        return invoke(store.cash_move, session_id, payload.kind, payload.amount_centavos, payload.reason, user['username'], payload.request_id, user['role'])

    @app.post('/api/cash/sessions/{session_id}/close')
    def closing(session_id: int, payload: Closing, user=Depends(cash_roles)):
        return invoke(store.cash_close, session_id, payload.counted_centavos, payload.reason, user['username'], user['role'])

    @app.post('/api/orders/{order_id}/refund')
    def refund(order_id: int, payload: Reason, user=Depends(roles('admin'))):
        return invoke(store.refund_order, order_id, payload.reason, user['username'])
