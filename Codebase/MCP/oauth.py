"""Supabase registers MCP clients and issues tokens after user approval."""
import json
import secrets
from pathlib import Path
from urllib.parse import urlsplit

from fastmcp.server.auth.providers.jwt import JWTVerifier
from fastmcp.server.auth.providers.supabase import SupabaseProvider
from starlette.responses import HTMLResponse

from Codebase.Shared.database import SUPABASE_KEY, SUPABASE_URL, setting

ORIGIN = setting("MCP_PUBLIC_ORIGIN").rstrip("/")
CONSENT_PAGE = Path(__file__).with_name("consent.html").read_text(encoding="utf-8")


class MCPVerifier(JWTVerifier):
    async def verify_token(self, token):
        access = await super().verify_token(token)
        if not access or not access.expires_at:
            return None
        claims = access.claims
        if not claims.get("client_id") or claims.get("role") != "authenticated":
            return None
        if claims.get("mystilltrue_mcp") is not True:
            return None
        if not claims.get("sub") or claims.get("is_anonymous"):
            return None
        return access


def oauth_provider():
    # Local development still works without cloud settings.
    if not ORIGIN:
        return None
    url = urlsplit(ORIGIN)
    if (not url.hostname or ORIGIN != f"https://{url.hostname}"
            or url.path or url.query or url.fragment):
        raise ValueError("Set MCP_PUBLIC_ORIGIN to the HTTPS origin without /mcp.")
    if not SUPABASE_URL.startswith("https://") or not SUPABASE_KEY.startswith("sb_publishable_"):
        raise ValueError("OAuth requires an HTTPS Supabase URL and an sb_publishable_ key.")
    algorithm = setting("SUPABASE_JWT_ALGORITHM") or "ES256"
    if algorithm not in ("ES256", "RS256"):
        raise ValueError("Choose the project's ES256 or RS256 signing algorithm.")
    issuer = f"{SUPABASE_URL}/auth/v1"
    verifier = MCPVerifier(
        jwks_uri=f"{issuer}/.well-known/jwks.json",
        issuer=issuer, audience=f"{ORIGIN}/mcp", algorithm=algorithm,
    )
    return SupabaseProvider(
        project_url=SUPABASE_URL, base_url=ORIGIN, token_verifier=verifier,
        resource_name="MyStillTrue", scopes_supported=["email"],
    )


async def consent_page(request):
    nonce = secrets.token_urlsafe(24)
    config = json.dumps({
        "url": SUPABASE_URL, "key": SUPABASE_KEY, "origin": ORIGIN,
    }).replace("<", r"\u003c")
    html = CONSENT_PAGE.replace("__NONCE__", nonce).replace("__CONFIG__", config)
    return HTMLResponse(html, headers={
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Frame-Options": "DENY",
        "Content-Security-Policy": (
            f"default-src 'none'; script-src 'nonce-{nonce}'; style-src 'nonce-{nonce}'; "
            f"connect-src {SUPABASE_URL}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
        ),
    })
