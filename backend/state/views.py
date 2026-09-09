from django.db import transaction
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .blob import default_date, find_item, flatten_items, new_item, normalize
from .models import CalendarState

KEY = "default"


class StateView(APIView):
    """GET/PUT the whole AppState blob, guarded by optimistic concurrency.

    A PUT must echo back the `base_updated_at` the client last saw (from its last
    GET or PUT). If the stored row has moved on since — another device wrote in
    between — the write is rejected with 409 and the current server state, instead
    of silently clobbering it. The client then resolves (load latest / keep mine).
    `force: true` bypasses the check (the "keep mine" path).
    """

    def get(self, request):
        obj = CalendarState.objects.filter(key=KEY).first()
        return Response({
            "data": obj.data if obj else None,
            "updated_at": obj.updated_at if obj else None,
        })

    def put(self, request):
        obj = CalendarState.objects.filter(key=KEY).first()
        if obj is not None and not request.data.get("force"):
            base = parse_datetime(request.data.get("base_updated_at") or "")
            # No base, or a base older than the stored row → the client is working
            # from state another device has already superseded. Reject, don't stomp.
            if base is None or base != obj.updated_at:
                return Response(
                    {"data": obj.data, "updated_at": obj.updated_at},
                    status=status.HTTP_409_CONFLICT,
                )
        obj, _ = CalendarState.objects.update_or_create(
            key=KEY, defaults={"data": request.data.get("data")}
        )
        return Response({"updated_at": obj.updated_at})


# ── Scoped endpoints (Phase M0) ────────────────────────────────────────────────
# Server-side merge of small operations into the blob, so tiny clients (widgets,
# the watch) never need the whole document or the base_updated_at dance. Writes
# run under a row lock (select_for_update) and advance updated_at, so full-blob
# clients detect the change (their next stale PUT 409s into "Load latest").


class TodayView(APIView):
    """GET /api/today[?date=YYYY-MM-DD] — the compact today-document.

    Flat depth-first rows (content + parentId/depth) plus the default inbox's
    top-level count. Callers should pass their own local date; the server-side
    default only knows the server clock + the synced day-start hour.
    """

    def get(self, request):
        obj = CalendarState.objects.filter(key=KEY).first()
        data = normalize(obj.data if obj else None)
        date = request.query_params.get("date") or default_date(data)
        day = data["days"].get(date) or {}
        return Response({
            "date": date,
            "items": flatten_items(day.get("items") or []),
            "inboxCount": len(data["inboxes"][0].get("items") or []),
            "updated_at": obj.updated_at if obj else None,
        })


class ItemsView(APIView):
    """POST /api/items — quick-add without the full-blob contract.

    Body: {text, type?, date?, division?, startTime?, endTime?, priority?, inbox?}.
    Appends to the day's top level (default: the server-resolved today), or to the
    default inbox when `inbox` is true. The server assigns the id and merges under
    a row lock, so concurrent quick-adds never conflict with each other.
    """

    def post(self, request):
        text = request.data.get("text")
        if not isinstance(text, str) or not text.strip():
            return Response({"detail": "text is required"}, status=status.HTTP_400_BAD_REQUEST)
        item = new_item(request.data)
        with transaction.atomic():
            obj, _ = CalendarState.objects.select_for_update().get_or_create(key=KEY)
            data = normalize(obj.data)
            if request.data.get("inbox"):
                data["inboxes"][0].setdefault("items", []).append(item)
            else:
                date = request.data.get("date") or default_date(data)
                data["days"].setdefault(date, {"items": []}).setdefault("items", []).append(item)
            obj.data = data
            obj.save()
        return Response({"id": item["id"], "updated_at": obj.updated_at}, status=status.HTTP_201_CREATED)


class ItemView(APIView):
    """PATCH /api/items/<id> — mutate one item anywhere in the tree.

    Body (all optional; only present keys are applied): {done, state, text,
    startTime, endTime, priority}. `done: true/false` maps to state done/todo;
    an explicit `state` wins over `done`. Null startTime/endTime clears the field.
    """

    def patch(self, request, item_id):
        with transaction.atomic():
            obj = CalendarState.objects.select_for_update().filter(key=KEY).first()
            data = normalize(obj.data if obj else None)
            item = find_item(data, item_id)
            if item is None:
                return Response({"detail": "item not found"}, status=status.HTTP_404_NOT_FOUND)
            body = request.data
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
            obj.data = data
            obj.save()
        return Response({"updated_at": obj.updated_at})
