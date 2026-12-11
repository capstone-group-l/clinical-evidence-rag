import psycopg
from fastapi import APIRouter, Depends
from psycopg.rows import dict_row

from app.auth import get_current_user
from app.config import Settings
from app.pipeline import Pipeline, get_pipeline
from app.schemas import AnswerResponse, Citation, QueryRequest
from app.validation import validate_citation_ids

router = APIRouter()

NLI_REJECTED_MESSAGE = "Insufficient evidence concluded by NLI Verifier"
NLI_WARNING = (
    "Some statements in this answer are only partly supported by the "
    "sources, or conflict with another source. Check the citations."
)


def save_query(user_id: str, question: str, result: AnswerResponse) -> None:
    settings = Settings()
    with psycopg.connect(settings.database_url) as conn:
        query_id = conn.execute(
            """
            INSERT INTO queries (user_id, query_text, response_text)
            VALUES (%s::uuid, %s, %s)
            RETURNING query_id
            """,
            (
                user_id,
                question,
                result.answer
                or "Insufficient evidence to answer the question.",
            ),
        ).fetchone()[0]
        for citation in result.citations:
            conn.execute(
                """
                INSERT INTO citations (query_id, chunk_id, supported)
                VALUES (%s, %s, %s)
                """,
                (query_id, citation.chunk_id, True),
            )
        conn.execute(
            """
            INSERT INTO audit_log (user_id, query_id, action, timestamp)
            VALUES (%s::uuid, %s, %s, CURRENT_TIMESTAMP)
            """,
            (user_id, query_id, "medical_judgment_agreed"),
        )


def get_query_history(user_id: str) -> list[dict]:
    settings = Settings()
    with psycopg.connect(settings.database_url, row_factory=dict_row) as conn:
        rows = conn.execute(
            """
            SELECT q.query_id::text AS query_id, q.query_text,
                   q.response_text, q.created_at, c.chunk_id,
                   c.supported, ch.document_id, d.title, ch.text,
                   ch.position, d.source_url, d.publish_date
            FROM queries AS q
            LEFT JOIN citations AS c ON c.query_id = q.query_id
            LEFT JOIN chunks AS ch ON ch.id = c.chunk_id
            LEFT JOIN documents AS d ON d.id = ch.document_id
            WHERE q.user_id = %s::uuid
            ORDER BY q.created_at DESC, c.citation_id
            """,
            (user_id,),
        ).fetchall()

    history = {}
    for row in rows:
        item = history.setdefault(
            row["query_id"],
            {
                "query_id": row["query_id"],
                "query_text": row["query_text"],
                "response_text": row["response_text"],
                "created_at": row["created_at"],
                "sources": [],
            },
        )
        if row["chunk_id"] is not None:
            item["sources"].append(
                {
                    "chunk": {
                        "id": row["chunk_id"],
                        "document_id": row["document_id"],
                        "title": row["title"],
                        "text": row["text"],
                        "position": row["position"],
                        "source_url": row["source_url"],
                        "publish_date": row["publish_date"],
                    },
                    "supported": row["supported"],
                }
            )
    return list(history.values())


# Returns a grounded answer with citations, or insufficient_evidence.
@router.post(
    "/query",
    response_model=AnswerResponse,
    summary="Answer a Clinical Question",
)
def post_query(
    request: QueryRequest,
    pipeline: Pipeline = Depends(get_pipeline),
    user: dict = Depends(get_current_user),
) -> AnswerResponse:
    passages = pipeline.retriever.retrieve(request.question)
    if not passages:
        result = AnswerResponse(status="insufficient_evidence")
    else:
        generated = pipeline.generator.generate(request.question, passages)
        if validate_citation_ids(generated, passages):
            result = AnswerResponse(
                status="insufficient_evidence",
                tokens_used=generated.tokens_used,
            )
        elif not pipeline.verifier.verify(generated, passages):
            result = AnswerResponse(
                status="insufficient_evidence",
                tokens_used=generated.tokens_used,
            )
        else:
            # Drop duplicate IDs, keeping their order.
            cited_ids = list(dict.fromkeys(generated.cited_chunk_ids))
            by_id = {p.chunk.id: p for p in passages}
            result = AnswerResponse(
                status="answered",
                answer=generated.text,
                citations=[Citation(chunk_id=i) for i in cited_ids],
                sources=[by_id[i] for i in cited_ids],
                tokens_used=generated.tokens_used,
            )

    save_query(user["user_id"], request.question, result)
    return result

    verification = pipeline.verifier.verify(generated, passages)
    if verification.verdict == "rejected":
        return AnswerResponse(
            status="insufficient_evidence",
            message=NLI_REJECTED_MESSAGE,
            tokens_used=generated.tokens_used,
        )
    if verification.verdict == "warning":
        warning = NLI_WARNING
    else:
        warning = None

    # Drop duplicate IDs, keeping their order.
    cited_ids = list(dict.fromkeys(generated.cited_chunk_ids))
    by_id = {p.chunk.id: p for p in passages}
    return AnswerResponse(
        status="answered",
        answer=generated.text,
        citations=[Citation(chunk_id=i) for i in cited_ids],
        sources=[by_id[i] for i in cited_ids],
        tokens_used=generated.tokens_used,
        warning=warning,
    )


@router.get("/queries", summary="Get My Query History")
def get_my_query_history(user: dict = Depends(get_current_user)) -> list[dict]:
    return get_query_history(user["user_id"])
