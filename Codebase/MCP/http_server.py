"""Start with python -m Codebase.MCP.http_server from the project root."""
from uuid import UUID

import uvicorn
from pydantic import BaseModel, Field
from fastapi import FastAPI, HTTPException, Request
from fastmcp import FastMCP

from fastmcp.server.dependencies import get_http_request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from Codebase import library
from Codebase.database import signed_in_client

mcp = FastMCP("MyStillTrue")


def with_link(item):
    item["link"] = f"http://127.0.0.1:8000/responses/{item['response_id']}"
    return item


def tool_database():
    return get_http_request().state.db


@mcp.tool()
def save_response(question: str, answer: str, model: str,
                  tags: list[str] | None = None,
                  source: str = "Unknown",
                  request_key: str | None = None) -> dict:
    """Save an explicitly requested Q&A verbatim. Ask for the model if unknown. Reuse the key on retry."""
    receipt = library.save(tool_database(), question, answer, tags, source, model, request_key)
    return with_link(receipt)


@mcp.tool()
def search_responses(query: str = "", tag: str = "", page: int = 1) -> dict:
    """Find saved responses by text or exact tag. Return up to ten full current answers per page."""
    matches = library.search(tool_database(), query, tag, page)
    matches["results"] = [with_link(item) for item in matches["results"]]
    return matches


@mcp.tool()
def get_response_status(response_id: str) -> dict:
    """Read a response's status without running a check."""
    response = library.read(tool_database(), response_id)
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
    # Keep the landing page public. All response operations require a user.
    auth = request.headers.get("authorization", "")
    if request.url.path != "/" or auth:
        try:
            request.state.db = await run_in_threadpool(signed_in_client, auth)
        except PermissionError as error:
            return JSONResponse({"detail": str(error)}, status_code=401,
                                headers={"WWW-Authenticate": "Bearer"})
    return await call_next(request)


@app.get("/")
def home(request: Request):
    info = {"server": "MyStillTrue", "MCP": "/mcp"}
    if hasattr(request.state, "db"):
        info["saved"] = library.count(request.state.db)
    return info


class AnswerUpdate(BaseModel):
    expected_version: int = Field(ge=1)
    answer: str = Field(pattern=r"\S")
    model: str = Field(pattern=r"\S")
    source: str = "Unknown"


@app.put("/api/v1/responses/{response_id}/answer")
def replace_answer(response_id: UUID, update: AnswerUpdate, request: Request):
    result = library.replace_answer(request.state.db, str(response_id), **update.model_dump())
    if result.get("error") == "unavailable":
        raise HTTPException(404, "Response unavailable.")
    if result.get("error") == "conflict":
        raise HTTPException(409, "The answer changed. Reload it before editing.")
    return result


@app.get("/api/v1/responses/{response_id}")
@app.get("/responses/{response_id}")
def read_response(response_id: str, request: Request):
    response = library.read(request.state.db, response_id, compare=True)
    if response is None:
        raise HTTPException(404, "Response unavailable.")
    return with_link(response)


app.mount("/", mcp_app)


def main():
    uvicorn.run(app, host="127.0.0.1", port=8000)


if __name__ == "__main__":
    main()
