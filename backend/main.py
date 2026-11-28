"""Run locally with: python -m uvicorn backend.main:app --host 127.0.0.1."""
from .api import create_app

app = create_app()
