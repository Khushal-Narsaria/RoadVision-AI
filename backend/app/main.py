"""RoadVision API: road-damage reports, accounts, statistics and detection."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session

from .config import Settings, load_settings
from .db import init_db, make_engine
from .detector import get_detector
from .routers import auth, detect, reports, stats
from .seed import seed_demo

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    engine = make_engine(settings.database_url)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        init_db(engine)
        if settings.seed_demo:
            with Session(engine) as session:
                seed_demo(session, settings.demo_password)
        yield
        engine.dispose()

    app = FastAPI(
        title="RoadVision API",
        version="2.0.0",
        lifespan=lifespan,
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.engine = engine

    # Explicit origins only. Tokens travel in the Authorization header, so no cookies are needed.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        max_age=600,
    )

    @app.get("/api/health", tags=["meta"])
    def health() -> dict:
        return {
            "status": "ok",
            "model_loaded": get_detector(settings.model_path) is not None,
            "seeded_demo": settings.seed_demo,
        }

    for r in (auth.router, reports.router, stats.router, detect.router):
        app.include_router(r)
    return app
