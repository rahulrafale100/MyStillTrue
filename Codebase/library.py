"""Response operations shared by MCP and the browser routes."""
from uuid import UUID


def save(db, question, answer, tags, source, model, request_key):
    if not question.strip() or not answer.strip():
        raise ValueError("Both question and answer are required.")

    if not model or not model.strip():
        raise ValueError("Model is required.")

    # One database call saves the question and answer together.
    return db.rpc("save_response", {
        "p_question": question,
        "p_answer": answer,
        "p_tags": tags or [],
        "p_source": source,
        "p_model": model,
        "p_key": request_key,
    }).execute().data


def search(db, query, tag, page):
    if page < 1:
        raise ValueError("Pages start at 1.")
    return db.rpc("search_responses", {
        "p_query": query, "p_tag": tag, "p_page": page,
    }).execute().data


def replace_answer(db, response_id, expected_version, answer, model, source):
    return db.rpc("replace_response_answer", {
        "p_response_id": response_id,
        "p_expected_version": expected_version,
        "p_answer": answer,
        "p_model": model,
        "p_source": source,
    }).execute().data


def read(db, response_id, compare=False):
    try:
        response_id = str(UUID(response_id))
    except ValueError:
        return None
    view = "response_details" if compare else "current_responses"
    rows = db.table(view).select("*").eq("response_id", response_id).execute().data
    return rows[0] if rows else None


def count(db):
    return db.table("responses").select("response_id", count="exact", head=True).execute().count
