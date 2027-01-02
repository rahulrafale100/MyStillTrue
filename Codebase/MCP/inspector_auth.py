"""Local Inspector sign-in. HTTP clients always supply their own credentials."""
import asyncio
import json
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit

from keyring.backends.macOS import Keyring
from supabase import AsyncClient
from supabase_auth.errors import AuthApiError

from Codebase.Shared.database import get_supabase

LOGIN = "Run uv run python -m Codebase.MCP.inspector_auth from the project folder."
_refresh_lock = asyncio.Lock()


async def _save(client, session):
    if not session or not session.refresh_token or not session.expires_at:
        raise PermissionError(f"No renewable Supabase session. {LOGIN}")
    tokens = {
        "access_token": session.access_token,
        "refresh_token": session.refresh_token,
        "expires_at": session.expires_at,
    }
    await asyncio.to_thread(
        Keyring().set_password, "MyStillTrue Inspector", str(client.supabase_url), json.dumps(tokens)
    )


async def inspector_token(client: AsyncClient) -> str:
    """Keep simultaneous tools from trying to renew the same token twice."""
    try:
        async with _refresh_lock:
            saved = await asyncio.to_thread(
                Keyring().get_password, "MyStillTrue Inspector", str(client.supabase_url)
            )
            if not saved:
                raise PermissionError(LOGIN)
            tokens = json.loads(saved)
            token = tokens["access_token"]
            if tokens["expires_at"] <= time.time() + 60:
                login = await client.auth.refresh_session(tokens["refresh_token"])
                await _save(client, login.session)
                token = login.session.access_token

        # Other tools can verify their sessions while this request is in flight.
        if not await client.auth.get_user(token):
            raise PermissionError(LOGIN)
    except AuthApiError as error:
        raise PermissionError(f"Supabase sign-in failed ({error.code or error.status}). {LOGIN}") from None
    return token


CALLBACK = "http://127.0.0.1:8765/callback"


class SignInCallback(BaseHTTPRequestHandler):
    def log_message(self, *args):
        # The URL contains a one-time login code.
        pass

    def do_GET(self):
        url = urlsplit(self.path)
        if self.headers.get("Host") != "127.0.0.1:8765" or url.path != "/callback":
            self.send_error(404)
            return

        params = parse_qs(url.query)
        self.server.code = params.get("code", [""])[0]
        self.send_response(200 if self.server.code else 400)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(b"Return to the MyStillTrue terminal to check sign-in. You can close this tab.")


def browser_login(url):
    """Run the local browser and callback listener together in a worker thread."""
    with HTTPServer(("127.0.0.1", 8765), SignInCallback) as server:
        server.code = None
        print("Finish Google sign-in in your browser within five minutes.")
        if not webbrowser.open(url):
            print("Open this sign-in URL locally:", url)
        deadline = time.monotonic() + 300
        while server.code is None and time.monotonic() < deadline:
            server.timeout = 1
            server.handle_request()

    if not server.code:
        raise SystemExit(f"Sign-in cancelled or timed out. Check the Supabase redirect URL {CALLBACK}")
    return server.code


async def sign_in():
    # Keep the same client for the entire Google login and code exchange.
    async with get_supabase() as client:
        login = await client.auth.sign_in_with_oauth({
            "provider": "google",
            "options": {"redirect_to": CALLBACK},
        })
        code = await asyncio.to_thread(browser_login, login.url)
        login = await client.auth.exchange_code_for_session({"auth_code": code})
        if not login.session:
            raise SystemExit("Google sign-in did not return a Supabase session.")
        verified = await client.auth.get_user(login.session.access_token)
        if not verified or not verified.user:
            raise SystemExit("Supabase could not verify this account.")
        await _save(client, login.session)
        print("Signed in. Supabase user ID:", verified.user.id)
        print("Inspector session saved in macOS Keychain.")


if __name__ == "__main__":
    asyncio.run(sign_in())
