"""HTTP API for the read-only content packs (rules, spells, monsters...)."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Request, Response

from .packs import PackRegistry, Payload

router = APIRouter(prefix="/api/packs")


def get_packs(request: Request) -> PackRegistry:
    return request.app.state.packs


PacksDep = Annotated[PackRegistry, Depends(get_packs)]


def json_payload(
    payload: Payload, accept_encoding: str | None, if_none_match: str | None
) -> Response:
    """Compressed when the client accepts it (the monsters file is ~1 MB, ~150 KB gzipped)."""
    etag = f'"{payload.etag}"'
    # Packs only change with the app, but revalidating is cheap and survives an update.
    headers = {"ETag": etag, "Cache-Control": "no-cache", "Vary": "Accept-Encoding"}
    if if_none_match == etag:
        return Response(status_code=304, headers=headers)
    if accept_encoding and "gzip" in accept_encoding:
        headers["Content-Encoding"] = "gzip"
        return Response(payload.gzipped, media_type="application/json", headers=headers)
    return Response(payload.raw, media_type="application/json", headers=headers)


@router.get("")
def list_packs(packs: PacksDep) -> list[dict[str, Any]]:
    return [pack.info() for pack in packs.packs.values()]


@router.get("/{pack_id}/index")
def pack_index(
    pack_id: str,
    packs: PacksDep,
    accept_encoding: Annotated[str | None, Header()] = None,
    if_none_match: Annotated[str | None, Header()] = None,
) -> Response:
    """Every entry's key, kind, name and a few filterable facets."""
    return json_payload(packs.get(pack_id).index_payload(), accept_encoding, if_none_match)


@router.get("/{pack_id}/kinds/{kind}")
def pack_kind(
    pack_id: str,
    kind: str,
    packs: PacksDep,
    accept_encoding: Annotated[str | None, Header()] = None,
    if_none_match: Annotated[str | None, Header()] = None,
) -> Response:
    """All entries of one kind, in full."""
    return json_payload(packs.get(pack_id).kind_payload(kind), accept_encoding, if_none_match)
