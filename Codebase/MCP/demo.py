"""Run this in a second terminal while mcp_server.py is running."""
import asyncio

import httpx
from fastmcp import Client

from Codebase.MCP.inspector_auth import inspector_token
from Codebase.Shared.database import get_supabase

example = {
    "question": "How do I print hello in Python?",
    "answer": "Try this code:\n```python\nprint('hello')\n```\n",
    "tags": ["python"],
    "source": "Local demo",
    "model": "demo-model",
    "request_key": "hello-example-with-model",
}


async def find_example(client, response_id):
    page_number = 1
    while True:
        found = await client.call_tool("search_responses", {
            "query": "print", "tag": "Python", "page": page_number,
        })
        for item in found.data["results"]:
            if item["response_id"] == response_id:
                return item
        if page_number * 10 >= found.data["total"]:
            raise AssertionError("The saved response was missing from search.")
        page_number += 1


async def main():
    async with get_supabase() as db:
        token = await inspector_token(db)
    async with Client("http://127.0.0.1:8000/mcp", auth=token) as client:
        tools = await client.list_tools()
        print("Connected. Tools available:", [tool.name for tool in tools])

        saved = await client.call_tool("save_response", example)
        receipt = saved.data
        print("Saved:", receipt["link"])

        retry = await client.call_tool("save_response", example)
        assert retry.data == receipt

        # Both reads depend on the save, but neither has to wait for the other.
        response_id = receipt["response_id"]
        item, status = await asyncio.gather(
            find_example(client, response_id),
            client.call_tool("get_response_status", {"response_id": response_id}),
        )
        assert status.data["response_id"] == item["response_id"]
        assert item["answer"] == example["answer"]
        print("Found:", item["question"])
        print("Status:", status.data["status"])

        async with httpx.AsyncClient() as browser:
            page = await browser.get(receipt["link"], headers={"Authorization": f"Bearer {token}"})
            page.raise_for_status()
            assert page.json()["answer"] == example["answer"]
            print("The original code block and spacing match.")


if __name__ == "__main__":
    asyncio.run(main())
