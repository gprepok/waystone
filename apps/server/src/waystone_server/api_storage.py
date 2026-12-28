"""HTTP API for libraries, documents, events and live change notifications."""

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from .session import Session
from .storage import ANY_REV, Library, StorageError
from .storage.assets import MAX_ASSET_BYTES
from .storage.conflicts import find_conflict_copies
from .storage.errors import InvalidDocument, LibraryReadOnly, RevisionConflict
from .storage.library import LIBRARY_FORMAT_VERSION
from .storage.publish import publish_player_view
from .storage.trash import TrashResult

router = APIRouter(prefix="/api")
log = logging.getLogger(__name__)

KEEPALIVE_SECONDS = 15


def get_session(request: Request) -> Session:
    return request.app.state.session


SessionDep = Annotated[Session, Depends(get_session)]


def get_library(session: SessionDep) -> Library:
    return session.library


LibraryDep = Annotated[Library, Depends(get_library)]


def storage_error_response(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StorageError)
    body: dict[str, Any] = {"error": exc.code, "message": str(exc)}
    if isinstance(exc, RevisionConflict):
        body["currentRev"] = exc.current_rev
    if isinstance(exc, InvalidDocument) and exc.issues:
        body["issues"] = exc.issues
    if isinstance(exc, LibraryReadOnly):
        body["reason"] = exc.reason
    return JSONResponse(body, status_code=exc.status)


def library_info(library: Library) -> dict[str, Any]:
    return {
        "id": library.id,
        "name": library.name,
        "path": str(library.root),
        "formatVersion": library.format_version,
        "supportedFormatVersion": LIBRARY_FORMAT_VERSION,
        # null, "newer_format" (update Waystone), "upgrade_required" (snapshot + upgrade first)
        # or "player_view" (published for players)
        "readOnly": library.read_only,
        # {sourceId, publishedAt} when this is a published player view
        "playerView": library.player_view,
    }


def os_error_response(_: Request, exc: Exception) -> JSONResponse:
    """A file-system failure (disk full, permission denied, locked by a sync tool...).

    Reported as JSON like every storage error, so the UI can show what went wrong.
    """
    assert isinstance(exc, OSError)
    log.exception("Storage I/O failed", exc_info=exc)
    reason = exc.strerror or type(exc).__name__
    return JSONResponse(
        {"error": "storage_error", "message": f"Couldn't access the file: {reason}"},
        status_code=500,
    )


# --- Libraries ---------------------------------------------------------------------------------


class OpenLibraryBody(BaseModel):
    path: str


class CreateLibraryBody(BaseModel):
    path: str
    name: str = Field(min_length=1, max_length=200)


@router.get("/library")
def current_library(session: SessionDep) -> dict[str, Any]:
    library = session.library_or_none
    return {"open": library is not None, "library": library and library_info(library)}


@router.post("/library/open")
async def open_library(body: OpenLibraryBody, session: SessionDep) -> dict[str, Any]:
    return library_info(await session.open(body.path))


@router.post("/library/create")
async def create_library(body: CreateLibraryBody, session: SessionDep) -> dict[str, Any]:
    return library_info(await session.create(body.path, body.name))


@router.post("/library/close", status_code=204)
async def close_library(session: SessionDep) -> None:
    await session.close()


@router.post("/library/upgrade")
async def upgrade_library(session: SessionDep) -> dict[str, Any]:
    """Snapshot the open older-format library, then upgrade it (PLANNING.md §6.5 rule 3)."""
    library, snapshot = await session.upgrade()
    return {"library": library_info(library), "snapshot": snapshot.to_json()}


# --- Snapshots ---------------------------------------------------------------------------------


@router.get("/snapshots")
def list_snapshots(session: SessionDep) -> dict[str, Any]:
    library = session.library
    return {
        "folder": str(session.snapshots.folder),
        "snapshots": [s.to_json() for s in session.snapshots.list(library.id)],
    }


@router.post("/snapshots", status_code=201)
async def take_snapshot(session: SessionDep) -> dict[str, Any]:
    snapshot = await asyncio.to_thread(session.snapshots.take, session.library, "manual")
    return snapshot.to_json()


@router.post("/snapshots/{snapshot_id}/restore")
async def restore_snapshot(snapshot_id: str, session: SessionDep) -> dict[str, Any]:
    if session.library.read_only in ("newer_format", "player_view"):
        raise LibraryReadOnly(session.library.read_only)
    library, before = await session.restore(snapshot_id)
    return {"library": library_info(library), "before": before.to_json()}


@router.delete("/snapshots/{snapshot_id}", status_code=204)
async def delete_snapshot(snapshot_id: str, session: SessionDep) -> None:
    await asyncio.to_thread(session.snapshots.delete, session.library.id, snapshot_id)


@router.get("/library/recent")
def recent_libraries(session: SessionDep) -> list[dict[str, str]]:
    return session.settings.recent_libraries()


# --- Documents ---------------------------------------------------------------------------------


class WriteDocumentBody(BaseModel):
    data: dict[str, Any]
    # The revision the client last read: null = create (must not exist), "*" = overwrite anyway.
    expectedRev: str | None


@router.get("/docs")
def list_documents(library: LibraryDep, prefix: str = "") -> list[dict[str, Any]]:
    return [
        {"path": d.path, "size": d.size, "modified": d.modified}
        for d in library.documents.list(prefix)
    ]


@router.get("/docs/{path:path}")
def read_document(path: str, library: LibraryDep) -> JSONResponse:
    doc = library.documents.read(path)
    return JSONResponse(
        {
            "path": doc.path,
            "rev": doc.rev,
            "data": doc.data,
            "migrated": doc.migrated,
            "readOnly": doc.read_only,
        },
        headers={"ETag": f'"{doc.rev}"'},
    )


@router.put("/docs/{path:path}")
def write_document(path: str, body: WriteDocumentBody, library: LibraryDep) -> dict[str, str]:
    rev = library.documents.write(path, body.data, body.expectedRev)
    return {"path": path, "rev": rev}


@router.delete("/docs/{path:path}", status_code=204)
async def delete_document(
    path: str, session: SessionDep, expectedRev: Annotated[str, Query()] = ANY_REV
) -> None:
    """Deleting moves the document to the trash (PLANNING.md §6.5 rule 8)."""
    result = await asyncio.to_thread(session.library.trash.put, path, expectedRev)
    publish_trash_result(session, result, "deleted")


@router.get("/conflicts")
def list_conflicts(library: LibraryDep) -> list[dict[str, str]]:
    return [{"path": c.path, "original": c.original} for c in find_conflict_copies(library.root)]


# --- Pictures (PLANNING.md Phase 3b, M1) ----------------------------------------------------------


@router.post("/assets", status_code=201)
async def upload_asset(request: Request, library: LibraryDep, world: str) -> dict[str, Any]:
    """Store the request body (a PNG, JPEG or WebP picture) in `world`'s pictures."""
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_ASSET_BYTES:
            raise InvalidDocument(f"Pictures can be up to {MAX_ASSET_BYTES // (1024 * 1024)} MB")
    info = await asyncio.to_thread(library.assets.put, world, bytes(body))
    return info.to_json()


@router.get("/assets/{path:path}")
async def read_asset(
    path: str, library: LibraryDep, w: Annotated[int | None, Query(ge=16, le=16384)] = None
) -> FileResponse:
    """The picture, or a smaller copy of it for showing it `w` pixels wide."""
    full, content_type = await asyncio.to_thread(library.assets.variant, path, w)
    # A stored picture never changes (a new one gets a new path), so it can be cached for good.
    return FileResponse(
        full,
        media_type=content_type,
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


@router.delete("/assets/{path:path}", status_code=204)
async def delete_asset(path: str, session: SessionDep) -> None:
    """Deleting a picture moves it to the trash, like a document."""
    result = await asyncio.to_thread(session.library.trash.put, path)
    publish_trash_result(session, result, "deleted")


# --- Trash -------------------------------------------------------------------------------------


def publish_trash_result(session: Session, result: TrashResult, change: str) -> None:
    # Moving a whole folder is a single rename, which file watchers report only for the folder,
    # so tell the UI about every document that disappeared or came back.
    for path in result.documents:
        event: dict[str, Any] = {"type": change, "path": path}
        if path in result.revs:
            event["rev"] = result.revs[path]
        session.hub.publish(event)
    session.hub.publish({"type": "trash-changed"})


class TrashBody(BaseModel):
    document: str
    # Checked against `document`, so nothing the user hasn't seen is deleted.
    expectedRev: str = ANY_REV
    # Delete the folder that contains `document` (a world or campaign with everything in it).
    folder: bool = False


@router.post("/trash", status_code=201)
async def trash_document(body: TrashBody, session: SessionDep) -> dict[str, Any]:
    trash = session.library.trash
    result = await asyncio.to_thread(trash.put, body.document, body.expectedRev, folder=body.folder)
    publish_trash_result(session, result, "deleted")
    return result.item


@router.get("/trash")
def list_trash(library: LibraryDep) -> list[dict[str, Any]]:
    return library.trash.list()


@router.post("/trash/{item_id}/restore")
async def restore_trash_item(item_id: str, session: SessionDep) -> dict[str, Any]:
    result = await asyncio.to_thread(session.library.trash.restore, item_id)
    publish_trash_result(session, result, "added")
    return result.item


@router.delete("/trash/{item_id}", status_code=204)
async def purge_trash_item(item_id: str, session: SessionDep) -> None:
    await asyncio.to_thread(session.library.trash.purge, item_id)
    session.hub.publish({"type": "trash-changed"})


@router.delete("/trash", status_code=204)
async def empty_trash(session: SessionDep) -> None:
    await asyncio.to_thread(session.library.trash.empty)
    session.hub.publish({"type": "trash-changed"})


# --- Player view ---------------------------------------------------------------------------------


@router.get("/publish")
def publish_target(session: SessionDep) -> dict[str, Any]:
    """Where this device last published the open library's player view."""
    return {"target": session.settings.publish_target(session.library.id)}


class PublishBody(BaseModel):
    folder: str = Field(min_length=1, max_length=1000)


@router.post("/publish")
async def publish(body: PublishBody, session: SessionDep) -> dict[str, Any]:
    library = session.library
    result = await asyncio.to_thread(publish_player_view, library, body.folder)
    await asyncio.to_thread(
        session.settings.remember_publish, library.id, Path(result.folder), result.published_at
    )
    return result.to_json()


# --- Events ------------------------------------------------------------------------------------


class AppendEventBody(BaseModel):
    stream: str
    type: str = Field(min_length=1, max_length=100)
    data: dict[str, Any] = Field(default_factory=dict)


@router.post("/events", status_code=201)
def append_event(body: AppendEventBody, library: LibraryDep) -> dict[str, Any]:
    return library.events.append(body.stream, body.type, body.data)


@router.get("/events")
def read_events(
    library: LibraryDep,
    stream: str,
    after: str | None = None,
    type: Annotated[list[str] | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=10_000)] = 1000,
    last: bool = False,
) -> list[dict[str, Any]]:
    types = set(type) if type else None
    return library.events.read(stream, after=after, types=types, limit=limit, last=last)


# --- Live changes (Server-Sent Events) -----------------------------------------------------------


@router.get("/changes")
async def changes(request: Request, session: SessionDep) -> StreamingResponse:
    async def stream() -> AsyncIterator[str]:
        async with session.hub.subscribe() as queue:
            yield ": connected\n\n"
            while not await request.is_disconnected():
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=KEEPALIVE_SECONDS)
                except TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        stream(), media_type="text/event-stream", headers={"Cache-Control": "no-store"}
    )
