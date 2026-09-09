from django.conf import settings
from django.http import FileResponse, Http404
from django.urls import include, path, re_path


def service_worker(request):
    """Serve the service worker from the origin root.

    A service worker only controls URLs beneath its own path, so sw.js must live at
    /sw.js for its scope to cover the whole app. Since W4 this is the KILL-SWITCH
    worker shipped with the new app (web/public/sw.js → dist/sw.js): the retired
    frontend's offline shell would otherwise keep serving old cached pages to
    returning visitors. `no-cache` keeps browsers revalidating it.
    """
    path_on_disk = settings.WEB_DIST / "sw.js"
    if not path_on_disk.exists():
        raise Http404("sw.js")
    resp = FileResponse(open(path_on_disk, "rb"), content_type="text/javascript")
    resp["Service-Worker-Allowed"] = "/"
    resp["Cache-Control"] = "no-cache"
    return resp


def _spa_index(dist):
    """SPA shells are served fresh (no-store) so a deploy switches everyone at once;
    the hashed assets under /static/ carry the long-lived caching instead."""
    path_on_disk = dist / "index.html"
    if not path_on_disk.exists():
        raise Http404("index.html")
    resp = FileResponse(open(path_on_disk, "rb"), content_type="text/html")
    resp["Cache-Control"] = "no-store"
    return resp


def spa(request):
    """The primary app (web/, W4)."""
    return _spa_index(settings.WEB_DIST)


def classic(request):
    """The pre-reboot interface, kept reachable at /classic."""
    return _spa_index(settings.FRONTEND_DIST)


urlpatterns = [
    path("api/", include("state.urls")),
    path("sw.js", service_worker),
    re_path(r"^classic(?:/.*)?$", classic),
    # SPA fallback: any non-API, non-static route serves the primary app's shell.
    re_path(r"^(?!api/|static/|classic).*$", spa),
]
