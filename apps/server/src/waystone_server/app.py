from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

from fastapi import APIRouter, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__, api_packs, api_storage
from .packs import PackRegistry
from .resources import content_dir
from .session import Session
from .settings import Settings
from .storage import StorageError

api = APIRouter(prefix="/api")

# The names this machine answers to. Anything else in a request's Host is a web page that
# pointed its own domain at 127.0.0.1 (DNS rebinding) to read or change the library.
LOCAL_HOSTS = frozenset({"127.0.0.1", "localhost", "[::1]"})
UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _host_name(host: str) -> str:
    """`localhost:5173` -> `localhost`; `[::1]:80` -> `[::1]`."""
    host = host.strip().lower()
    if host.startswith("["):
        return host[: host.find("]") + 1]
    return host.rsplit(":", 1)[0] if host.count(":") == 1 else host


def _refusal(request: Request) -> str | None:
    """Why a request must be refused, or None. Only this machine's own pages may use the API."""
    if _host_name(request.headers.get("host", "")) not in LOCAL_HOSTS:
        return "This server only answers to this computer (127.0.0.1 or localhost)."
    if request.method in UNSAFE_METHODS:
        # A browser names the page behind every cross-site request; tools and tests send none.
        origin = request.headers.get("origin")
        if origin is not None:
            parts = urlsplit(origin)
            own = request.headers.get("host", "").strip().lower()
            if parts.scheme not in ("http", "https") or parts.netloc.lower() != own:
                return "Changes are only accepted from Waystone's own pages."
        elif request.headers.get("sec-fetch-site") in ("cross-site", "same-site"):
            return "Changes are only accepted from Waystone's own pages."
    return None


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

    @app.middleware("http")
    async def local_only(request: Request, call_next):  # type: ignore[no-untyped-def]
        reason = _refusal(request)
        if reason is not None:
            return JSONResponse({"error": "forbidden", "message": reason}, status_code=403)
        response: Response = await call_next(request)
        return response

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
            # Only a plain relative path, checked before the disk is touched: no "..", no
            # absolute path or drive ("C:"), no backslashes.
            parts = PurePosixPath(path).parts
            unsafe = any(p == ".." or ":" in p or "\\" in p for p in parts)
            if not path or path.startswith("/") or unsafe:
                return FileResponse(index)
            root = static_dir.resolve()
            candidate = root.joinpath(*parts).resolve()
            # And still inside once links are followed.
            if candidate.is_relative_to(root) and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(index)

    return app
