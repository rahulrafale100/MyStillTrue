# MyStillTrue · Local MCP Inspector

Inspector starts a local Python process over STDIO. Its two tools share one development
profile. There is no user login, browser redirect, Keychain access or token to paste.
Use a development Supabase project with sample data only. Anyone able to run this
process can use the configured profile.

## One-time setup

1. In the MyStillTrue folder run `uv sync --inexact` if the packages are not installed.
2. In Supabase SQL Editor, run the updated [001_responses.sql](sql/001_responses.sql)
   as a single query. This installs the two server-only functions even if you ran the earlier script.
3. In Table Editor → profiles, copy a test user's owner_id. If profiles is empty,
   create a dedicated test user in Authentication → Users → Add user. The database
   creates its profile automatically. You never need to log in as that user.
4. In Project Settings → API Keys, get a secret key for the development project.
   Fill in these values in the MyStillTrue folder's ignored `.env` file.

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
MYSTILLTRUE_DEV_OWNER_ID=your-test-profile-uuid
```

The secret key has elevated database access. Keep it out of chat, Inspector, source
control and browser code. The server reads the owner from this file on each call.
Keep the publishable key for the separate web app.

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
You can also check the two rows in responses and response_versions in Supabase.
Reuse a request key only to retry the exact same save.

## How it works

- `MCP/mcp_server.py` accepts the tool inputs and calls a database function using `db.rpc`.
- `database.py` reads the secret key and the fixed development owner ID.
- `sql/001_responses.sql` saves the question and first answer together. Search returns
  the owner's latest answers, ten per page, with no text cut off.

## Optional authenticated HTTP server

This separate path is not needed for Inspector. The previous web server lives in
`MCP/http_server.py`. It uses the publishable key, checks user tokens and calls
`library.py`. The HTTP demo uses the GitHub session from `MCP/inspector_auth.py`.

## Response history

Every save and edit requires a nonblank model name. The demo uses a synthetic model and a new request key.
After previewing an edit, send an authenticated PUT to `/api/v1/responses/{id}/answer` with the current version number in `expected_version`, plus `answer`, `model` and optional `source`. A stale version returns 409. Reload before editing again.

To check history, save A, then replace it with B and C. Expect three rows for that response ID in response_versions. GET `/api/v1/responses/{id}` should show C as the answer and B in previous_version. Search covers only C. The HTML prototype is separate from this API.

Deletion and monitoring are still pending.
