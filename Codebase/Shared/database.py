"""Create a separate async Supabase client for each request."""
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from dotenv import dotenv_values
from supabase import AsyncClient, AsyncClientOptions, acreate_client
from supabase_auth.errors import AuthApiError


PROJECT_ROOT = Path(__file__).resolve().parents[2]


def setting(name: str) -> str:
    if name in os.environ:
        return os.environ[name].strip()
    settings = dotenv_values(PROJECT_ROOT / ".env")
    return (settings.get(name) or "").strip()


SUPABASE_URL = setting("SUPABASE_URL").rstrip("/")
SUPABASE_KEY = setting("SUPABASE_PUBLISHABLE_KEY")


@asynccontextmanager
async def get_supabase() -> AsyncIterator[AsyncClient]:
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise ValueError("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.")

    # Close the network connections even if a tool fails or gets cancelled.
    async with httpx.AsyncClient(timeout=30) as http:
        options = AsyncClientOptions(httpx_client=http, auto_refresh_token=False)
        yield await acreate_client(SUPABASE_URL, SUPABASE_KEY, options=options)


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
