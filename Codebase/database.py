"""Create a Supabase client using the project's .env file."""

import os
from pathlib import Path

from dotenv import load_dotenv
from supabase import Client, create_client


def get_supabase() -> Client:
    project_root = Path(__file__).resolve().parent.parent
    load_dotenv(project_root / ".env")

    url = os.getenv("SUPABASE_URL", "").strip()
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
    if not url or not key:
        raise ValueError("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.")

    return create_client(url, key)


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
