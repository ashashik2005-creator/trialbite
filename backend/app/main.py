"""FastAPI application entrypoint, startup lifespan (Atlas + Indexes + DSA Rebuild), and static serving."""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import get_settings
from app.db.indexes import ensure_indexes
from app.db.mongodb import close_mongo_connection, connect_to_mongo
from app.routers import addresses, admin, auth, coupons, driver, orders, restaurants, ws
from app.services.runtime import rebuild_runtime_state, runtime


FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Connect to MongoDB Atlas, verify indexes, and rebuild in-memory DSA structures."""
    db = await connect_to_mongo()
    await ensure_indexes(db)
    await rebuild_runtime_state(db)
    try:
        yield
    finally:
        await close_mongo_connection()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="TrailBite API",
        description="Food delivery & live GPS tracking backend powered by FastAPI, MongoDB Atlas, and plain-Python DSA.",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Register API & WebSocket routers
    app.include_router(auth.router)
    app.include_router(addresses.router)
    app.include_router(coupons.router)
    app.include_router(restaurants.router)
    app.include_router(orders.router)
    app.include_router(driver.router)
    app.include_router(admin.router)
    app.include_router(ws.router)

    @app.get("/api/health", tags=["Health"])
    async def health_check():
        current = get_settings()
        is_dev = current.APP_ENV.lower() in ("development", "dev", "local")
        return {
            "status": "ok",
            "is_dev": is_dev,
            "app_mode": current.app_mode,
            "is_live": current.is_live_mode,
            "is_demo": current.is_demo_mode,
            "active_orders_in_hashmap": len(runtime.active_orders),
            "dispatch_queue_size": len(runtime.dispatch_heap),
        }

    # Serve frontend static folders & SPA fallback at "/"
    if (FRONTEND_DIR / "index.html").exists():
        for folder in ("css", "js", "assets"):
            folder_path = FRONTEND_DIR / folder
            if folder_path.exists():
                app.mount(f"/{folder}", StaticFiles(directory=str(folder_path)), name=f"static-{folder}")

        @app.get("/", include_in_schema=False)
        async def serve_spa_root():
            return FileResponse(FRONTEND_DIR / "index.html")

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa_fallback(full_path: str):
            if full_path.startswith(("api/", "ws/")):
                raise HTTPException(status_code=404, detail="Endpoint not found.")
            current = get_settings()
            is_dev = current.APP_ENV.lower() in ("development", "dev", "local")
            clean_path = full_path.strip("/")
            if not is_dev and clean_path in ("style-guide", "brand-preview", "design-preview"):
                raise HTTPException(status_code=404, detail="Not found.")
            return FileResponse(FRONTEND_DIR / "index.html")

    return app


app = create_app()
