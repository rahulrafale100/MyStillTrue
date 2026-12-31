# MyStillTrue · Save a response in Supabase

The MCP server now uses PostgreSQL. Stopping the server leaves your saved examples in Supabase.
Previous in-memory examples are not copied. Use a development project and sample text.

## Set up once

1. From the MyStillTrue folder, run `uv sync --inexact`. Keep `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the project’s local `.env`. No admin key is needed.
2. In Supabase, open **SQL Editor** and run the entire [001_responses.sql](sql/001_responses.sql) file as one query. This includes response history and full-answer search. If the script reports missing model names, fill in the actual names in response_versions and rerun the whole file.
3. Under **Authentication → Users**, create a confirmed test user with an email and password. Use a dedicated test account. The demo asks for these details in the terminal. Keep your password out of chat and source files.

## Try it yourself

From the MyStillTrue folder, open two terminals.

1. Start the server with `uv run python -m Codebase.MCP.mcp_server`. The public page at http://127.0.0.1:8000/ shows the server name. It hides the response count until sign-in.
2. Run `uv run python -m Codebase.MCP.demo` in the second terminal. Sign in with your test user. The password stays hidden as you type.
3. The demo saves a sample, retries it, searches, reads its status and compares the full answer including the code block. Look for “The original code block and spacing match.”
4. Stop the server with Control+C, start it again and repeat the demo with the same account. Expect the same response ID and one row in each table for this example. A different account should get a different ID for the same example.

The demo sends a temporary sign-in token with every request. A plain browser link or an MCP client without a valid Supabase user token will receive 401. A signed-in request for someone else's response should receive 404. Keep the server local. Chatbot authorization and web sign-in are separate future steps.

## How a save works

- **MCP/demo.py** signs in and calls the tool. Use the same request key only for retries of an identical save.
- **MCP/mcp_server.py** checks sign-in before allowing access to the tools or private links.
- **database.py** connects to Supabase using the signed-in user's permissions.
- **library.py** asks PostgreSQL to save, search or read responses.
- **sql/001_responses.sql** creates profiles, responses and response_versions. The question and tags live in responses. The exact answer, source and model live in response_versions. The current_responses view combines them for reading. Row-level security limits reads to the signed-in owner. The save function writes both rows together and gets the owner from the session.

## Response history

Every save and edit requires a nonblank model name. The demo uses a synthetic model and a new request key.
After previewing an edit, send an authenticated PUT to `/api/v1/responses/{id}/answer` with the current version number in `expected_version`, plus `answer`, `model` and optional `source`. A stale version returns 409. Reload before editing again.

To check history, save A, then replace it with B and C. Expect three rows for that response ID in response_versions. GET `/api/v1/responses/{id}` should show C as the answer and B in previous_version. Search covers only C. The HTML prototype is separate from this API.

Deletion and monitoring are still pending.
