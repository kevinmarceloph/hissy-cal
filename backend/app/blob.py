"""Pure helpers over the state blob for the scoped endpoints (Phase M0).

The blob stays the source of truth (Stage 0.75 of the sync evolution — no row
normalization); these helpers let small operations be merged into it server-side so
tiny clients (widgets, the watch) never fight the full-blob optimistic-concurrency
check. Shapes mirror packages/shared: SyncDocument {days, inboxes, settings} with the
legacy `holdingItems` accepted on read and never written back.
"""
import uuid
from datetime import datetime, timedelta, timezone

DEFAULT_DAY_START_HOUR = 6


def normalize(data):
    """Coerce a stored blob (possibly None or legacy-shaped) into the current shape.

    Mirrors the shared `normalizeInboxes`: a fixed default-inbox id so independent
    normalizations converge, and the legacy `holdingItems` key is consumed (moved into
    `inboxes`) rather than preserved. Other keys (settings, …) pass through untouched.
    """
    data = dict(data or {})
    data.setdefault("days", {})
    inboxes = data.get("inboxes")
    if not isinstance(inboxes, list) or len(inboxes) == 0:
        data["inboxes"] = [{
            "id": "inbox-default", "name": "Inbox",
            "items": data.get("holdingItems") or [],
        }]
    data.pop("holdingItems", None)
    return data


def default_date(data):
    """Server-side fallback for ?date= — server-local today honoring the synced
    day-start hour.

    Callers (widgets/watch) should normally pass their own date: the server clock/zone
    is not the user's. This exists so a date-less call still does something sensible.
    """
    hour = ((data or {}).get("settings") or {}).get("dayStartHour", DEFAULT_DAY_START_HOUR)
    now = datetime.now()
    if now.hour < hour:
        now -= timedelta(days=1)
    return now.strftime("%Y-%m-%d")


def flatten_items(items, parent_id=None, depth=0):
    """Depth-first compact rows for the today-document: content fields + tree position."""
    rows = []
    for item in items:
        rows.append({
            "id": item.get("id"),
            "text": item.get("text", ""),
            "type": item.get("type", "task"),
            "state": item.get("state", "todo"),
            "done": item.get("state") in ("done", "cancelled"),
            "priority": item.get("priority", 0),
            "startTime": item.get("startTime"),
            "endTime": item.get("endTime"),
            "division": item.get("division"),
            "parentId": parent_id,
            "depth": depth,
        })
        rows.extend(flatten_items(item.get("children") or [], item.get("id"), depth + 1))
    return rows


def find_item(data, item_id):
    """The item dict with `item_id` anywhere in the tree (days + inboxes), or None."""
    def search(items):
        for item in items:
            if item.get("id") == item_id:
                return item
            found = search(item.get("children") or [])
            if found is not None:
                return found
        return None

    for day in data.get("days", {}).values():
        found = search(day.get("items") or [])
        if found is not None:
            return found
    for inbox in data.get("inboxes", []):
        found = search(inbox.get("items") or [])
        if found is not None:
            return found
    return None


def new_item(payload):
    """A fresh CalendarItem from a quick-add payload (content fields only — the synced
    document carries no view state, so no `expanded`)."""
    item = {
        "id": f"item-{uuid.uuid4()}",
        "type": payload.get("type") or "task",
        "text": payload["text"],
        "children": [],
        "state": "todo",
        "priority": payload.get("priority") or 0,
        "history": [{"type": "created", "at": datetime.now(timezone.utc).isoformat()}],
    }
    for key in ("division", "startTime", "endTime"):
        if payload.get(key):
            item[key] = payload[key]
    return item
