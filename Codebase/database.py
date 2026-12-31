"""Create a Supabase client using the project's .env file."""

import os
from pathlib import Path
from uuid import UUID

from dotenv import dotenv_values
from supabase import Client, ClientOptions, create_client


ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


def development_database() -> tuple[Client, str]:
    """Read the local Inspector settings without exporting secrets to other processes."""
    settings = dotenv_values(ENV_FILE, interpolate=False)
    url = settings.get("SUPABASE_URL")
    secret = settings.get("SUPABASE_SECRET_KEY")
    owner = settings.get("MYSTILLTRUE_DEV_OWNER_ID")
    if not url or not secret or not owner:
        raise ValueError("Set SUPABASE_URL, SUPABASE_SECRET_KEY and MYSTILLTRUE_DEV_OWNER_ID in .env.")
    if not secret.startswith("sb_secret_"):
        raise ValueError("Use a Supabase secret key beginning with sb_secret_ in .env.")
    return create_client(url, secret), str(UUID(owner))


def get_supabase(*, auto_refresh: bool = True) -> Client:
    # Read the file without caching its token in the process environment.
    settings = dotenv_values(ENV_FILE)
    url = (os.getenv("SUPABASE_URL") or settings.get("SUPABASE_URL") or "").strip()
    key = (os.getenv("SUPABASE_PUBLISHABLE_KEY") or settings.get("SUPABASE_PUBLISHABLE_KEY") or "").strip()
    if not url or not key:
        raise ValueError("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.")

    return create_client(url, key, options=ClientOptions(auto_refresh_token=auto_refresh))


def signed_in_client(authorization: str) -> Client:
    """Use a separate client for each request so users never share a session."""
    from supabase_auth.errors import AuthApiError

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise PermissionError("Please sign in.")
    client = get_supabase()
    try:
        user = client.auth.get_user(token)
    except AuthApiError:
        raise PermissionError("Please sign in again.") from None
    if not user:
        raise PermissionError("Please sign in again.")
    client.postgrest.auth(token)
    return client
