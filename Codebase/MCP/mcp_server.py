"""MyStillTrue MCP tools for local Inspector (STDIO) and authenticated HTTP."""
from contextlib import asynccontextmanager
from uuid import UUID

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastmcp import FastMCP
from fastmcp.server.dependencies import get_access_token, get_context, get_http_request
from pydantic import BaseModel, Field

from Codebase.MCP.inspector_auth import inspector_token
from Codebase.MCP.oauth import consent_page, oauth_provider
from Codebase.Shared import library
from Codebase.Shared.database import authenticate, get_supabase

oauth = oauth_provider()
mcp = FastMCP("MyStillTrue", auth=oauth)
if oauth:
    mcp.custom_route("/oauth/consent", methods=["GET"])(consent_page)


def has_detail_route():
    # Only the FastAPI app serves the response detail page.
    return get_context().transport != "stdio" and hasattr(get_http_request().state, "db")


def with_link(item):
    item["link"] = f"http://127.0.0.1:8000/responses/{item['response_id']}"
    return item


@asynccontextmanager
async def tool_database():
    # Only local Inspector calls may use the Mac's saved session.
    if get_context().transport == "stdio":
        async with get_supabase() as db:
            token = await inspector_token(db)
            db.postgrest.auth(token)
            yield db
        return

    if oauth:
        # Only use a verified Supabase access token issued for this MCP server.
        access = get_access_token()
        if not access or not await oauth.verify_token(access.token):
            raise PermissionError("Reconnect your app through MyStillTrue OAuth.")
        async with get_supabase() as db:
            db.postgrest.auth(access.token)
            yield db
        return

    request = get_http_request()
    db = getattr(request.state, "db", None)
    if db is not None:
        yield db
        return

    # Gateway loads the MCP object without FastAPI. Keep its OAuth token separate.
    auth = request.headers.get("X-MyStillTrue-Authorization")
    if not auth:
        raise PermissionError(
            "Missing Supabase sign-in. Send X-MyStillTrue-Authorization: Bearer <user access token>."
        )
    async with get_supabase() as db:
        await authenticate(db, auth)
        yield db


@mcp.tool()
async def save_response(
    question: str, answer: str, model: str,
    tags: list[str] | None = None, source: str = "Unknown",
    request_key: str | None = None,
) -> dict:
    """Save an explicitly requested Q&A verbatim. Ask for the model if unknown. Reuse the key on retry."""
    async with tool_database() as db:
        receipt = await library.save(db, question, answer, tags, source, model, request_key)
    return with_link(receipt) if has_detail_route() else receipt


@mcp.tool()
async def search_responses(query: str = "", tag: str = "", page: int = 1) -> dict:
    """Find saved responses by text or exact tag. Return up to ten full current answers per page."""
    async with tool_database() as db:
        matches = await library.search(db, query, tag, page)
    if has_detail_route():
        matches["results"] = [with_link(item) for item in matches["results"]]
    return matches


@mcp.tool()
async def get_response_status(response_id: str) -> dict:
    """Read a response's status without running a check."""
    async with tool_database() as db:
        response = await library.read(db, response_id)
    if response is None:
        raise ValueError("Response unavailable.")
    return {
        "response_id": response_id,
        "status": "Not checked yet",
        "validation_enabled": response["validation_enabled"],
        "topic_tracking_enabled": response["topic_tracking_enabled"],
        "last_checked": None,
        "topics": [], "claims": [], "corrections": [], "topic_updates": [],
    }


# FastAPI serves the browser links and starts MCP alongside them.
mcp_app = mcp.http_app(path="/mcp", stateless_http=True, json_response=True)
app = FastAPI(lifespan=mcp_app.lifespan)


@app.middleware("http")
async def sign_in(request: Request, call_next):
    # FastMCP must be allowed to issue its own OAuth challenge and serve discovery.
    if oauth and (request.url.path in {"/mcp", "/mcp/", "/oauth/consent"}
                  or request.url.path.startswith("/.well-known/")):
        return await call_next(request)

    # Keep the landing page public. All response operations require a user.
    auth = request.headers.get("authorization", "")
    if request.url.path == "/" and not auth:
        return await call_next(request)

    async with get_supabase() as db:
        try:
            await authenticate(db, auth)
        except PermissionError as error:
            return JSONResponse({"detail": str(error)}, status_code=401,
                                headers={"WWW-Authenticate": "Bearer"})
        request.state.db = db
        return await call_next(request)


@app.get("/")
async def home(request: Request):
    info = {"server": "MyStillTrue", "MCP": "/mcp"}
    if hasattr(request.state, "db"):
        info["saved"] = await library.count(request.state.db)
    return info


class AnswerUpdate(BaseModel):
    expected_version: int = Field(ge=1)
    answer: str = Field(pattern=r"\S")
    model: str = Field(pattern=r"\S")
    source: str = "Unknown"


@app.put("/api/v1/responses/{response_id}/answer")
async def replace_answer(response_id: UUID, update: AnswerUpdate, request: Request):
    result = await library.replace_answer(request.state.db, str(response_id), **update.model_dump())
    if result.get("error") == "unavailable":
        raise HTTPException(404, "Response unavailable.")
    if result.get("error") == "conflict":
        raise HTTPException(409, "The answer changed. Reload it before editing.")
    return result


@app.get("/api/v1/responses/{response_id}")
@app.get("/responses/{response_id}")
async def read_response(response_id: str, request: Request):
    response = await library.read(request.state.db, response_id, compare=True)
    if response is None:
        raise HTTPException(404, "Response unavailable.")
    return with_link(response)


app.mount("/", mcp_app)


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
