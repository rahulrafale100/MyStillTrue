# MyStillTrue · Local MCP Inspector

Inspector runs the tools locally over STDIO. They use the Google account signed in on this Mac.
All local clients that run this server under the same macOS account share that saved session.

## One-time setup

1. From the MyStillTrue folder, run `uv sync --inexact` if needed.
2. For a new database, run [001_responses.sql](sql/001_responses.sql) in Supabase SQL Editor.
3. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the project root `.env`.

## Sign in with Google

1. In Supabase, open Authentication → Providers → Google. Copy the callback URL shown there.
2. In Google Cloud, add that URL to the authorized redirect URIs of a Web application OAuth client. Enter its client ID and secret in Supabase and enable Google. See the [Supabase Google setup guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
3. In Supabase → Authentication → URL Configuration, add `http://127.0.0.1:8765/callback` to Redirect URLs. Leave the Site URL unchanged.

From the MyStillTrue folder, run `uv run python -m Codebase.MCP.inspector_auth`.
Complete Google sign-in in your browser. Compare the printed user ID with Authentication → Users.
The helper saves the verified session in macOS Keychain. All local tools use this session. They refresh it when needed. Signing in again replaces the saved account for this project.

## Your first save and search

From the MyStillTrue folder run

```sh
cd Codebase/MCP
uv run fastmcp dev inspector mcp_server.py
```

Connect using STDIO. Under Tools, run **save_response** with this sample.

```json
{
  "question": "What is a Python list?",
  "answer": "A list is an ordered collection. Example: [1, 2, 3].",
  "model": "demo-model",
  "request_key": "list-example-1"
}
```

Copy the returned response_id. Run **search_responses** with `{"query":"Python list"}`.
Look for the same ID and full answer. Restart Inspector and search again without saving.
In Supabase, check that the owner_id in responses and response_versions matches the user ID printed at sign-in. Earlier rows belonging to a different development user stay with that user.
Reuse a request key only to retry the exact same save. To check status, pass the saved response_id to **get_response_status**.

## How it works

- `MCP/mcp_server.py` accepts the tool inputs and gets the signed-in session.
- `library.py` validates the inputs and calls Supabase for both servers.
- `database.py` creates the Supabase client with the publishable key. The sign-in helper verifies the saved user session and adds its access token.
- `sql/001_responses.sql` uses the signed-in user ID and saves the question and first answer together. Search returns
  the owner's latest answers, ten per page, with no text cut off.

## Run the same server over HTTP

Run `uv run python -m Codebase.MCP.mcp_server` from the project folder. In a second terminal, run `uv run python -m Codebase.MCP.demo`. The demo uses the Google session from `MCP/inspector_auth.py`. Only the HTTP server adds browser links to results.

### Try concurrent requests

The demo saves a sample response, retries the same save, then starts search and status
together using `asyncio.gather`. Both tools can yield while Supabase responds. The demo
checks the returned IDs and full answer. Look for `Found:`, `Status:` and
`The original code block and spacing match.` This checks results, not throughput.

The server uses a separate async Supabase client per HTTP request or STDIO tool call.
The Mac Keychain and browser callback use worker threads because their APIs are blocking.
Restart the server after changing `.env`. To copy a fresh HTTP authorization header
for Inspector on macOS, run this from the project folder in a trusted terminal.

```sh
uv run python - <<'PYTHON'
import asyncio
import subprocess
from Codebase.database import get_supabase
from Codebase.MCP.inspector_auth import inspector_token

async def copy_header():
    async with get_supabase() as db:
        token = await inspector_token(db)
    subprocess.run(["pbcopy"], input=f"Bearer {token}", text=True, check=True)

asyncio.run(copy_header())
PYTHON
```

Paste the clipboard into the Authorization header for your local server only.
Keep it private and clear the clipboard after use.

## Test the hosted MCP object

Gateway runs `Codebase/MCP/mcp_server.py:mcp` without the FastAPI middleware.
Configure `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for that deployment.
Leave Gateway authentication enabled. For this manual test use a dedicated Supabase
test user and a trusted client that forwards custom headers over HTTPS.

1. Open the deployed MCP URL in standalone Inspector using Streamable HTTP.
2. Use the clipboard command above. Paste its value (including Bearer) into a
   **custom header** named `X-MyStillTrue-Authorization`. Leave Authorization for Gateway.
3. Reconnect, then call `search_responses` before trying a save.

The header must reach the tool on every request. If it is stripped, the tool
will report a missing Supabase sign-in. This is a manual test, not automatic
account linking. Remove the header after testing. Never store a user's token
as a shared deployment variable or send it in tool arguments.

## Response history

Every save and edit requires a nonblank model name. The demo uses a synthetic model and a new request key.
After previewing an edit, send an authenticated PUT to `/api/v1/responses/{id}/answer` with the current version number in `expected_version`, plus `answer`, `model` and optional `source`. A stale version returns 409. Reload before editing again.

To check history, save A, then replace it with B and C. Expect three rows for that response ID in response_versions. GET `/api/v1/responses/{id}` should show C as the answer and B in previous_version. Search covers only C. The HTML prototype is separate from this API.

Deletion and monitoring are still pending.
