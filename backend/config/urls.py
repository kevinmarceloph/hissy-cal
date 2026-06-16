from django.conf import settings
from django.http import FileResponse, Http404
from django.urls import include, path, re_path
from django.views.generic import TemplateView


def service_worker(request):
    """Serve the offline app-shell service worker from the origin root.

    A service worker only controls URLs beneath its own path, so sw.js must live at /sw.js
    (not /static/sw.js, where WhiteNoise serves the rest of the built bundle) for its scope to
    cover the whole app. The file ships in the Vite build output (frontend/public/sw.js →
    dist/sw.js). `no-cache` keeps the browser revalidating it so a new deploy's SW is picked up.
    """
    path_on_disk = settings.FRONTEND_DIST / "sw.js"
    if not path_on_disk.exists():
        raise Http404("sw.js")
    resp = FileResponse(open(path_on_disk, "rb"), content_type="text/javascript")
    resp["Service-Worker-Allowed"] = "/"
    resp["Cache-Control"] = "no-cache"
    return resp


urlpatterns = [
    path("api/", include("state.urls")),
    path("sw.js", service_worker),
    # SPA fallback: any non-API, non-static route returns the built index.html so the
    # client app can boot. Only effective when frontend/dist has been built (prod).
    re_path(r"^(?!api/|static/).*$", TemplateView.as_view(template_name="index.html")),
]
