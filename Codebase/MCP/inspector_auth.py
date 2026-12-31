"""Local Inspector sign-in. HTTP clients always supply their own credentials."""
import json
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit
from threading import Lock

from supabase import Client
from supabase_auth.errors import AuthApiError

from Codebase.database import get_supabase

LOGIN = "Run uv run python -m Codebase.MCP.inspector_auth from the project folder."
_refresh_lock = Lock()


def _keychain():
    # Load the Mac-specific backend only for local Inspector connections.
    from keyring.backends.macOS import Keyring
    return Keyring()


def _save(client, session):
    if not session or not session.refresh_token or not session.expires_at:
        raise PermissionError(f"No renewable Supabase session. {LOGIN}")
    tokens = {
        "access_token": session.access_token,
        "refresh_token": session.refresh_token,
        "expires_at": session.expires_at,
    }
    _keychain().set_password("MyStillTrue Inspector", str(client.supabase_url), json.dumps(tokens))


def inspector_session() -> tuple[Client, str]:
    """Refresh on demand and save the new token pair before the next tool call."""
    client = get_supabase(auto_refresh=False)
    with _refresh_lock:
        saved = _keychain().get_password("MyStillTrue Inspector", str(client.supabase_url))
        if not saved:
            raise PermissionError(LOGIN)
        tokens = json.loads(saved)
        token = tokens["access_token"]
        try:
            if tokens["expires_at"] <= time.time() + 60:
                session = client.auth.refresh_session(tokens["refresh_token"]).session
                _save(client, session)
                token = session.access_token
            if not client.auth.get_user(token):
                raise PermissionError(LOGIN)
        except AuthApiError as error:
            raise PermissionError(f"Supabase sign-in failed ({error.code or error.status}). {LOGIN}") from None
    return client, token


def inspector_client() -> Client:
    client, token = inspector_session()
    client.postgrest.auth(token)
    return client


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


def sign_in():
    client = get_supabase(auto_refresh=False)
    with HTTPServer(("127.0.0.1", 8765), SignInCallback) as server:
        server.code = None
        login = client.auth.sign_in_with_oauth({
            "provider": "google",
            "options": {"redirect_to": CALLBACK},
        })
        print("Finish Google sign-in in your browser within five minutes.")
        if not webbrowser.open(login.url):
            print("Open this sign-in URL locally:", login.url)
        deadline = time.monotonic() + 300
        while server.code is None and time.monotonic() < deadline:
            server.timeout = 1
            server.handle_request()

    if not server.code:
        raise SystemExit(f"Sign-in cancelled or timed out. Check the Supabase redirect URL {CALLBACK}")
    # Use the same client so Supabase can verify the one-time code.
    login = client.auth.exchange_code_for_session({"auth_code": server.code})
    if not login.session:
        raise SystemExit("Google sign-in did not return a Supabase session.")
    verified = client.auth.get_user(login.session.access_token)
    if not verified or not verified.user:
        raise SystemExit("Supabase could not verify this account.")
    _save(client, login.session)
    print("Signed in. Supabase user ID:", verified.user.id)
    print("Inspector session saved in macOS Keychain.")


if __name__ == "__main__":
    sign_in()
