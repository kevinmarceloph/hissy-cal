from django.urls import include, path, re_path
from django.views.generic import TemplateView

urlpatterns = [
    path("api/", include("state.urls")),
    # SPA fallback: any non-API, non-static route returns the built index.html so the
    # client app can boot. Only effective when frontend/dist has been built (prod).
    re_path(r"^(?!api/|static/).*$", TemplateView.as_view(template_name="index.html")),
]
