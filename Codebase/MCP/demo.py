"""Run this in a second terminal while mcp_server.py is running."""
import asyncio
from getpass import getpass

import httpx
from fastmcp import Client

from ..database import get_supabase

example = {
    "question": "How do I print hello in Python?",
    "answer": "Try this code:\n```python\nprint('hello')\n```\n",
    "tags": ["python"],
    "source": "Local demo",
    "model": "demo-model",
    "request_key": "hello-example-with-model",
}


async def main():
    login = get_supabase().auth.sign_in_with_password({
        "email": input("Supabase test email: ").strip(),
        "password": getpass("Test password: "),
    })
    token = login.session.access_token
    async with Client("http://127.0.0.1:8000/mcp", auth=token) as client:
        tools = await client.list_tools()
        print("Connected. Tools available:", [tool.name for tool in tools])

        saved = await client.call_tool("save_response", example)
        receipt = saved.data
        print("Saved:", receipt["link"])

        retry = await client.call_tool("save_response", example)
        assert retry.data == receipt

        page_number = 1
        while True:
            found = await client.call_tool("search_responses", {
                "query": "print", "tag": "Python", "page": page_number,
            })
            results = found.data["results"]
            if any(item["response_id"] == receipt["response_id"] for item in results):
                print("Found:", example["question"])
                break
            if page_number * 10 >= found.data["total"]:
                raise AssertionError("The saved response was missing from search.")
            page_number += 1

        status = await client.call_tool("get_response_status", {"response_id": receipt["response_id"]})
        print("Status:", status.data["status"])

        async with httpx.AsyncClient() as browser:
            page = await browser.get(receipt["link"], headers={"Authorization": f"Bearer {token}"})
            page.raise_for_status()
            assert page.json()["answer"] == example["answer"]
            print("The original code block and spacing match.")


if __name__ == "__main__":
    asyncio.run(main())
