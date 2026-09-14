import hmac
import os

from fastapi import HTTPException, Request


def require_token(request: Request):
    """Single shared secret from the API_TOKEN env var (the Phase 9 contract; real
    accounts arrive in Phase B2).

    Accepts `Authorization: Token <secret>` or `X-API-Key: <secret>`. Missing, wrong,
    or unset-server-token all reject with 401; WWW-Authenticate keeps it 401 (not 403),
    matching the Django-era behavior.
    """
    header = request.headers.get("authorization", "")
    if header.startswith("Token "):
        provided = header[len("Token "):]
    else:
        provided = request.headers.get("x-api-key")
    expected = os.environ.get("API_TOKEN")
    if not provided or not expected or not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status_code=401,
            detail="Authentication credentials were not provided." if not provided else "Invalid token",
            headers={"WWW-Authenticate": "Token"},
        )
