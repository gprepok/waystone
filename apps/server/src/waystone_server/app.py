from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import __version__, api_packs, api_storage
from .packs import PackRegistry
from .resources import content_dir
from .session import Session
from .settings import Settings
from .storage import StorageError

api = APIRouter(prefix="/api")


@api.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "app": "waystone", "version": __version__}


def create_app(
    static_dir: Path | None = None,
    settings: Settings | None = None,
    packs: PackRegistry | None = None,
    *,
    reopen_last: bool = True,
) -> FastAPI:
    """Build the app. When `static_dir` holds a built web UI, it is served at `/`."""
    session = Session(settings or Settings())

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        # Pick up where the user left off (issue #18).
        if reopen_last:
            await session.reopen_last()
        yield
        await session.close()

    app = FastAPI(
        title="Waystone",
        version=__version__,
        docs_url="/api/swagger",  # /api/docs is the documents API
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.session = session
    app.state.packs = packs if packs is not None else PackRegistry(content_dir())
    app.add_exception_handler(StorageError, api_storage.storage_error_response)
    app.add_exception_handler(OSError, api_storage.os_error_response)
    app.include_router(api)
    app.include_router(api_storage.router)
    app.include_router(api_packs.router)

    if static_dir is not None and (static_dir / "index.html").is_file():
        index = static_dir / "index.html"
        app.mount("/assets", StaticFiles(directory=static_dir / "assets"), name="assets")

        # SPA fallback: any non-API path serves a real file if present, else index.html.
        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str) -> FileResponse:
            if path == "api" or path.startswith("api/"):
                raise HTTPException(status_code=404)
            candidate = (static_dir / path).resolve()
            if path and candidate.is_file() and candidate.is_relative_to(static_dir.resolve()):
                return FileResponse(candidate)
            return FileResponse(index)

    return app
