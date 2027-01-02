# MyStillTrue

For chatbots, go to [Connect apps with OAuth](#connect-apps-with-oauth).
Leave `MCP_PUBLIC_ORIGIN` unset for the local HTTP demo.

## Local MCP Inspector

Inspector runs the tools locally over STDIO. They use the Google account signed in on this Mac.
All local clients that run this server under the same macOS account share that saved session.

## One-time setup

1. From the MyStillTrue folder, run `uv sync --inexact` if needed.
2. For a new database, run [001_responses.sql](sql/001_responses.sql) followed by [002_delete_response.sql](sql/002_delete_response.sql) in Supabase SQL Editor. Existing installations on 001 need only 002 for deletion.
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
- `Shared/library.py` validates inputs and calls Supabase for MCP tools and browser routes.
- `Shared/database.py` creates the Supabase client with the publishable key. The sign-in helper verifies the saved user session and adds its access token.
- `Frontend/` contains the React dashboard and Knowledge Library. They use Supabase JS directly.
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
from Codebase.MCP.inspector_auth import inspector_token
from Codebase.Shared.database import get_supabase

async def copy_header():
    async with get_supabase() as db:
        token = await inspector_token(db)
    subprocess.run(["pbcopy"], input=f"Bearer {token}", text=True, check=True)

asyncio.run(copy_header())
PYTHON
```

Paste the clipboard into the Authorization header for your local server only.
Keep it private and clear the clipboard after use.

## Connect apps with OAuth

Use one public MCP URL for Claude, ChatGPT, Gemini and other compatible clients.
Dynamic Client Registration (DCR) lets apps register themselves with Supabase.
Each app still needs your approval. Sign in with the same Google account to share
your library. Apps handle token renewal when supported.

Use a separate deployment for your first attempt. Replace `https://YOUR-HOST`
with its HTTPS origin (lowercase hostname, no path or trailing slash). Use a
Supabase project dedicated to MyStillTrue. Enabling DCR lets anyone register
an app, and other tables in a shared project may allow access to OAuth users.

### 1. Prepare Supabase

1. Check that the active Supabase JWT signing key uses ES256 or RS256. A legacy
   shared signing secret won't work here. Keep your existing Google provider settings.
2. In Authentication → URL Configuration, record the old Site URL first. Set Site URL
   to `https://YOUR-HOST` and add `https://YOUR-HOST/oauth/consent` to Redirect URLs.
   Keep the local Inspector callback. Site URL affects the whole project, so use a
   development project if another app depends on that address.
3. Under Authentication → OAuth Server, enable the server and set Authorization Path
   to `/oauth/consent`. Keep DCR off until you finish the access rules and routing
   checks below. No individual chatbot IDs or secrets are needed for DCR.
   [Supabase MCP guide](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication)

### 2. Limit access to approved apps

Run the updated [001_responses.sql](sql/001_responses.sql) in Supabase SQL Editor,
even on an existing installation. Then run this once with your real MCP URL.
Repeat only if you move the server.

```sql
insert into mystilltrue_private.mcp_server (resource_url)
values ('https://YOUR-HOST/mcp')
on conflict (singleton) do update set resource_url = excluded.resource_url;
```

In Authentication → Hooks enable the **Custom Access Token** hook using the Postgres
function `public.mystilltrue_access_token`. If another hook is active, merge the logic
before switching. The hook runs on sign-in and refresh. It marks tokens for this
MCP URL only for approved user and app pairs. Apps can read the owner's current
responses and display name and save new answers. They cannot replace answers or edit
profiles. [Supabase OAuth security](https://supabase.com/docs/guides/auth/oauth-server/token-security)

### 3. Deploy and check routing

Keep `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (starts with `sb_publishable_`).
Add these settings to the new deployment. Remove `CLAUDE_OAUTH_CLIENT_ID` if set.

```dotenv
MCP_PUBLIC_ORIGIN=https://YOUR-HOST
SUPABASE_JWT_ALGORITHM=ES256
```

Use RS256 if that is your project's algorithm. Leaving the origin unset selects
the original Inspector mode.

FastMCP Cloud can use `Codebase/MCP/mcp_server.py:mcp` only if it exposes the
custom routes and lets the app handle OAuth and the Authorization header.
Keep the existing Gateway-protected deployment intact. If Gateway handles sign-in
itself or hides these routes, use an HTTPS host that runs the whole app from the
repository root with a host-provided PORT.

```sh
uv run uvicorn Codebase.MCP.mcp_server:app --host 0.0.0.0 --port "$PORT" --no-access-log
```

Keep authorization codes out of proxy logs. If the hostname changes, update the
Supabase URLs, SQL mapping and deployment settings before connecting.

Check these in a private browser window before entering credentials.

- `https://YOUR-HOST/oauth/consent` should ask you to start from your chatbot.
- `https://YOUR-HOST/.well-known/oauth-protected-resource/mcp` should show
  `https://YOUR-HOST/mcp` and your Supabase URL ending in `/auth/v1` as the authorization server.
- Run `curl -i https://YOUR-HOST/mcp` without credentials. Expect HTTP 401 and a
  WWW-Authenticate header pointing to the protected resource metadata. Stop if
  you get a Gateway login, a different issuer, a missing page or unrestricted access.

### 4. Enable registration and try two chatbots

1. In Supabase → Authentication → OAuth Server, enable **Dynamic Client Registration**.
   Open `https://YOUR-HOST/.well-known/oauth-authorization-server`. Check that
   `registration_endpoint` points to your Supabase project. If missing, recheck DCR
   and hosting before connecting.
2. Add `https://YOUR-HOST/mcp` in a supported app. Choose OAuth and automatic
   registration (DCR) where offered. Leave manual client credentials blank.
   - [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) → Settings → Connectors → Add custom connector
   - [ChatGPT](https://developers.openai.com/api/docs/guides/custom-mcp-server) → Plugins → Add custom MCP server
   - [Gemini](https://support.google.com/gemini/answer/17209137) → Connected Apps → Custom apps

   Availability depends on your account. For a client without DCR, register its
   exact callback in Supabase OAuth Apps and configure its credentials in that client.
   The consent page accepts HTTPS callbacks and local loopback HTTP callbacks.
3. Sign in with Google. Check the callback address before approving. App names
   are self-reported. Try Deny first and confirm the new connection fails.
   Reconnect and choose Allow access.
4. Ask the first app to save a sample with a unique question and model name.
   Connect the second app using the same Google account and search for that question.
   Compare the full answer and response ID. Another account should never see it.
5. Repeat after the access token expires to check renewal. If sign-in loops, check
   the hook, signing algorithm and exact MCP URL. If migrating an already approved
   app, revoke its previous Supabase OAuth grant and reconnect for fresh consent.

Disconnect an app when done and revoke its Supabase OAuth grant to stop renewal.
Existing access tokens may remain valid until expiry. Review registered apps regularly.

## Test the hosted MCP object without app OAuth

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

## Knowledge Library

From `Codebase/Frontend`, run `npm ci` and `npm run dev -- --host 127.0.0.1`. Sign in and choose Knowledge library. Select a tag to filter the table or select a question to open its response. The frontend host must serve the React entry point for `/library` and `/responses/{id}`.

**Update answer** opens a draft. Preview it and save a new version using `replace_response_answer`. **Delete response** requires confirmation of the question and removal of every version. The `delete_response` RPC in migration 002 locks the same row as replacement and checks ownership and version. Both operations require a direct user session. A conflict requires reviewing the latest version again.

Run [library.sql](sql/tests/library.sql) only on a disposable test database after both migrations. It creates temporary test accounts within a transaction and rolls back.

Monitoring and delivery are pending. When adding those tables, include cleanup of private findings, jobs and pending alerts in the deletion transaction.
