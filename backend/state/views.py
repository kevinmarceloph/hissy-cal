from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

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
