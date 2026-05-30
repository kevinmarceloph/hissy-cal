from rest_framework.response import Response
from rest_framework.views import APIView

from .models import CalendarState

KEY = "default"


class StateView(APIView):
    """GET/PUT the whole AppState blob. Last-write-wins (single user)."""

    def get(self, request):
        obj = CalendarState.objects.filter(key=KEY).first()
        return Response({
            "data": obj.data if obj else None,
            "updated_at": obj.updated_at if obj else None,
        })

    def put(self, request):
        obj, _ = CalendarState.objects.update_or_create(
            key=KEY, defaults={"data": request.data.get("data")}
        )
        return Response({"updated_at": obj.updated_at})
