"""Authentification JWT (HMAC-SHA256) et contrôle d'accès par rôles (RBAC)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from typing import Callable

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from backend.app.config import Settings

ROLE_HIERARCHY = {
    "viewer": 1,
    "operator": 2,
    "admin": 3,
}

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    username: str
    role: str


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_access_token(username: str, role: str, settings: Settings) -> str:
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    now = int(time.time())
    payload = _b64url_encode(
        json.dumps(
            {
                "sub": username,
                "role": role,
                "iat": now,
                "exp": now + settings.api_token_ttl_minutes * 60,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = hmac.new(
        settings.api_jwt_secret.encode("utf-8"),
        signing_input,
        hashlib.sha256,
    ).digest()
    return f"{header}.{payload}.{_b64url_encode(signature)}"


def verify_access_token(token: str, settings: Settings) -> AuthenticatedUser:
    try:
        header_b64, payload_b64, sig_b64 = token.split(".")
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Jeton d'authentification invalide.",
        ) from exc

    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(
        settings.api_jwt_secret.encode("utf-8"),
        signing_input,
        hashlib.sha256,
    ).digest()

    try:
        actual_sig = _b64url_decode(sig_b64)
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Jeton d'authentification illisible.",
        ) from exc

    if not hmac.compare_digest(expected_sig, actual_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Signature du jeton invalide.",
        )

    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Jeton expiré, veuillez vous reconnecter.",
        )

    username = payload.get("sub")
    role = payload.get("role")
    if not isinstance(username, str) or role not in ROLE_HIERARCHY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Contenu du jeton invalide.",
        )
    return AuthenticatedUser(username=username, role=role)


def authenticate_user(username: str, password: str, settings: Settings) -> AuthenticatedUser | None:
    users = {
        settings.api_viewer_user: (settings.api_viewer_password, "viewer"),
        settings.api_operator_user: (settings.api_operator_password, "operator"),
        settings.api_admin_user: (settings.api_admin_password, "admin"),
    }
    entry = users.get(username)
    if entry is None:
        return None
    expected_password, role = entry
    if not expected_password or not hmac.compare_digest(password, expected_password):
        return None
    return AuthenticatedUser(username=username, role=role)


def get_settings_from_request(request: Request) -> Settings:
    return request.app.state.settings


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> AuthenticatedUser:
    settings = get_settings_from_request(request)
    if credentials and credentials.scheme.lower() == "bearer":
        return verify_access_token(credentials.credentials, settings)

    if x_api_key and settings.powerbi_api_key and hmac.compare_digest(x_api_key, settings.powerbi_api_key):
        return AuthenticatedUser(username="powerbi-service", role="viewer")

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentification requise (Bearer token ou X-API-Key).",
        headers={"WWW-Authenticate": "Bearer"},
    )


def require_role(min_role: str) -> Callable[[AuthenticatedUser], AuthenticatedUser]:
    min_level = ROLE_HIERARCHY[min_role]

    def _dependency(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
        if ROLE_HIERARCHY.get(user.role, 0) < min_level:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Droit insuffisant : rôle '{min_role}' requis (rôle actuel : '{user.role}').",
            )
        return user

    return _dependency
