from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm.attributes import flag_modified

from . import db
from .auth import require_token
from .blob import default_date, find_item, flatten_items, new_item, normalize

KEY = "default"

router = APIRouter(prefix="/api", dependencies=[Depends(require_token)])


async def json_body(request: Request) -> dict:
    try:
        body = await request.json()
    except Exception:
        return {}
    return body if isinstance(body, dict) else {}


def get_row(session, for_update=False):
    stmt = select(db.CalendarState).where(db.CalendarState.key == KEY)
    if for_update:
        stmt = stmt.with_for_update()  # sqlite dialect ignores this (single-writer anyway)
    return session.scalars(stmt).first()


def save(session, obj, data):
    # `data` shares nested objects with the loaded JSON, so equality-based change
    # detection can miss in-place edits — flag explicitly.
    obj.data = data
    flag_modified(obj, "data")
    obj.updated_at = db.now()
    session.flush()


@router.api_route("/state", methods=["GET", "HEAD"])
def get_state():
    """GET /api/state — the whole AppState blob + its concurrency stamp."""
    with db.SessionLocal() as session:
        obj = get_row(session)
        return {
            "data": obj.data if obj else None,
            "updated_at": db.iso(obj.updated_at) if obj else None,
        }


@router.put("/state")
async def put_state(request: Request):
    """PUT /api/state — replace the blob, guarded by optimistic concurrency.

    A PUT must echo back the `base_updated_at` the client last saw (from its last GET
    or PUT). If the stored row has moved on since — another device wrote in between —
    the write is rejected with 409 and the current server state, instead of silently
    clobbering it. The client then resolves (load latest / keep mine). `force: true`
    bypasses the check (the "keep mine" path).
    """
    body = await json_body(request)
    with db.SessionLocal() as session, session.begin():
        obj = get_row(session, for_update=True)
        if obj is not None and not body.get("force"):
            base = db.parse_dt(body.get("base_updated_at"))
            # No base, or a base older than the stored row → the client is working
            # from state another device has already superseded. Reject, don't stomp.
            if base is None or base != db.as_utc(obj.updated_at):
                return JSONResponse(
                    {"data": obj.data, "updated_at": db.iso(obj.updated_at)},
                    status_code=409,
                )
        if obj is None:
            obj = db.CalendarState(key=KEY)
            session.add(obj)
        save(session, obj, body.get("data"))
        return {"updated_at": db.iso(obj.updated_at)}


# ── Scoped endpoints (Phase M0) ────────────────────────────────────────────────
# Server-side merge of small operations into the blob, so tiny clients (widgets,
# the watch) never need the whole document or the base_updated_at dance. Writes
# run under a row lock (SELECT … FOR UPDATE) and advance updated_at, so full-blob
# clients detect the change (their next stale PUT 409s into "Load latest").


@router.api_route("/today", methods=["GET", "HEAD"])
def get_today(date: str | None = None):
    """GET /api/today[?date=YYYY-MM-DD] — the compact today-document.

    Flat depth-first rows (content + parentId/depth) plus the default inbox's
    top-level count. Callers should pass their own local date; the server-side
    default only knows the server clock + the synced day-start hour.
    """
    with db.SessionLocal() as session:
        obj = get_row(session)
        data = normalize(obj.data if obj else None)
        date = date or default_date(data)
        day = data["days"].get(date) or {}
        return {
            "date": date,
            "items": flatten_items(day.get("items") or []),
            "inboxCount": len(data["inboxes"][0].get("items") or []),
            "updated_at": db.iso(obj.updated_at) if obj else None,
        }


@router.post("/items", status_code=201)
async def post_item(request: Request):
    """POST /api/items — quick-add without the full-blob contract.

    Body: {text, type?, date?, division?, startTime?, endTime?, priority?, inbox?}.
    Appends to the day's top level (default: the server-resolved today), or to the
    default inbox when `inbox` is true. The server assigns the id and merges under
    a row lock, so concurrent quick-adds never conflict with each other.
    """
    body = await json_body(request)
    text = body.get("text")
    if not isinstance(text, str) or not text.strip():
        return JSONResponse({"detail": "text is required"}, status_code=400)
    item = new_item(body)
    with db.SessionLocal() as session, session.begin():
        obj = get_row(session, for_update=True)
        if obj is None:
            obj = db.CalendarState(key=KEY)
            session.add(obj)
        data = normalize(obj.data)
        if body.get("inbox"):
            data["inboxes"][0].setdefault("items", []).append(item)
        else:
            date = body.get("date") or default_date(data)
            data["days"].setdefault(date, {"items": []}).setdefault("items", []).append(item)
        save(session, obj, data)
        return {"id": item["id"], "updated_at": db.iso(obj.updated_at)}


@router.patch("/items/{item_id}")
async def patch_item(item_id: str, request: Request):
    """PATCH /api/items/<id> — mutate one item anywhere in the tree.

    Body (all optional; only present keys are applied): {done, state, text,
    startTime, endTime, priority}. `done: true/false` maps to state done/todo;
    an explicit `state` wins over `done`. Null startTime/endTime clears the field.
    """
    body = await json_body(request)
    with db.SessionLocal() as session, session.begin():
        obj = get_row(session, for_update=True)
        data = normalize(obj.data if obj else None)
        item = find_item(data, item_id)
        if item is None:
            return JSONResponse({"detail": "item not found"}, status_code=404)
        if "state" in body:
            item["state"] = body["state"]
        elif "done" in body:
            item["state"] = "done" if body["done"] else "todo"
        if "text" in body:
            item["text"] = body["text"]
        if "priority" in body:
            item["priority"] = body["priority"]
        for key in ("startTime", "endTime"):
            if key in body:
                if body[key] is None:
                    item.pop(key, None)
                else:
                    item[key] = body[key]
        save(session, obj, data)
        return {"updated_at": db.iso(obj.updated_at)}
