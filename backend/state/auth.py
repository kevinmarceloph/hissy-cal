import hmac
import os

from rest_framework import authentication, exceptions


class TokenUser:
    """Minimal authenticated principal — no DB user. `IsAuthenticated` checks
    `is_authenticated`, so this must be True (AnonymousUser would be rejected)."""

    is_authenticated = True


class SharedTokenAuthentication(authentication.BaseAuthentication):
    """Single shared secret from the API_TOKEN env var.

    Accepts `Authorization: Token <secret>` or `X-API-Key: <secret>`. No header →
    None (anonymous → IsAuthenticated rejects with 401). Wrong/unset → 401.
    No SessionAuthentication is used, so DRF does not enforce CSRF on these views.
    """

    def authenticate(self, request):
        header = request.META.get("HTTP_AUTHORIZATION", "")
        if header.startswith("Token "):
            provided = header[len("Token "):]
        else:
            provided = request.META.get("HTTP_X_API_KEY")
        if not provided:
            return None

        expected = os.environ.get("API_TOKEN")
        if not expected or not hmac.compare_digest(provided, expected):
            raise exceptions.AuthenticationFailed("Invalid token")
        return (TokenUser(), None)

    def authenticate_header(self, request):
        # Presence makes DRF return 401 (not 403) for missing/invalid credentials.
        return "Token"
