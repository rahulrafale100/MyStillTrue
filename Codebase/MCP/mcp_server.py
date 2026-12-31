"""Local development only. Start with uv run fastmcp dev inspector mcp_server.py."""
from fastmcp import FastMCP
from fastmcp.server.dependencies import get_context

from Codebase.database import development_database

mcp = FastMCP("MyStillTrue")


def local_database():
    # Never make the development account available over HTTP.
    if get_context().transport != "stdio":
        raise PermissionError("Use the local STDIO connection in Inspector.")
    return development_database()


@mcp.tool()
def save_response(question: str, answer: str, model: str,
                  tags: list[str] | None = None, source: str = "Unknown",
                  request_key: str | None = None) -> dict:
    """Save the complete question and answer. Reuse a request key only for retries."""
    if not question.strip() or not answer.strip() or not model.strip():
        raise ValueError("Question, answer and model are required.")

    db, owner = local_database()
    return db.rpc("save_response_for_owner", {
        "p_owner": owner,
        "p_question": question,
        "p_answer": answer,
        "p_model": model,
        "p_tags": tags or [],
        "p_source": source,
        "p_key": request_key,
    }).execute().data


@mcp.tool()
def search_responses(query: str = "", tag: str = "", page: int = 1) -> dict:
    """Find full current answers by text or tag. Leave filters empty to list them."""
    if page < 1:
        raise ValueError("Pages start at 1.")

    db, owner = local_database()
    return db.rpc("search_responses_for_owner", {
        "p_owner": owner, "p_query": query, "p_tag": tag, "p_page": page,
    }).execute().data


if __name__ == "__main__":
    # Keep the existing python -m entry point for the authenticated web server.
    import uvicorn
    from Codebase.MCP.http_server import app

    uvicorn.run(app, host="127.0.0.1", port=8000)
