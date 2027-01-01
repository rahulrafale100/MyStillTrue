"""Create a separate async Supabase client for each request."""
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from dotenv import dotenv_values
from supabase import AsyncClient, AsyncClientOptions, acreate_client
from supabase_auth.errors import AuthApiError


# Read configuration once at startup, outside the request handlers.
_settings = dotenv_values(Path(__file__).resolve().parent.parent / ".env")
_URL = (os.getenv("SUPABASE_URL") or _settings.get("SUPABASE_URL") or "").strip()
_KEY = (os.getenv("SUPABASE_PUBLISHABLE_KEY") or _settings.get("SUPABASE_PUBLISHABLE_KEY") or "").strip()
del _settings


@asynccontextmanager
async def get_supabase() -> AsyncIterator[AsyncClient]:
    if not _URL or not _KEY:
        raise ValueError("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.")

    # Close the network connections even if a tool fails or gets cancelled.
    async with httpx.AsyncClient(timeout=30) as http:
        options = AsyncClientOptions(httpx_client=http, auto_refresh_token=False)
        yield await acreate_client(_URL, _KEY, options=options)


async def authenticate(client: AsyncClient, authorization: str) -> None:
    """Verify the caller before using their token for database queries."""
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise PermissionError("Please sign in.")
    try:
        user = await client.auth.get_user(token)
    except AuthApiError:
        raise PermissionError("Please sign in again.") from None
    if not user:
        raise PermissionError("Please sign in again.")
    client.postgrest.auth(token)
