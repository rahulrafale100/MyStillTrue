"""Local development only. Start with uv run fastmcp dev inspector mcp_server.py."""
from fastmcp import FastMCP
from fastmcp.server.dependencies import get_context

from Codebase import library
from Codebase.MCP.inspector_auth import inspector_client

mcp = FastMCP("MyStillTrue")


def local_database():
    # Only local STDIO tools may use the session saved in macOS Keychain.
    if get_context().transport != "stdio":
        raise PermissionError("Use the local STDIO connection in Inspector.")
    return inspector_client()


@mcp.tool()
def save_response(question: str, answer: str, model: str,
                  tags: list[str] | None = None, source: str = "Unknown",
                  request_key: str | None = None) -> dict:
    """Save the complete question and answer. Reuse a request key only for retries."""
    return library.save(local_database(), question, answer, tags, source, model, request_key)


@mcp.tool()
def search_responses(query: str = "", tag: str = "", page: int = 1) -> dict:
    """Find full current answers by text or tag. Leave filters empty to list them."""
    return library.search(local_database(), query, tag, page)


if __name__ == "__main__":
    # Preserve the original HTTP startup command.
    from Codebase.MCP.http_server import main

    main()
