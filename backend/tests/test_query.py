import pytest
from app.api.v1.endpoints import query
from app.api.v1.endpoints.query import NLI_REJECTED_MESSAGE
from app.auth import get_current_user
from app.fakes import AlwaysPassVerifier, FakeRetriever, StubGenerator
from app.main import app
from app.pipeline import Pipeline, get_pipeline
from app.schemas import GeneratedAnswer, VerificationResult
from fastapi.testclient import TestClient

client = TestClient(app)

INSUFFICIENT = {
    "status": "insufficient_evidence",
    "answer": None,
    "citations": [],
    "sources": [],
}

USER = {
    "user_id": "00000000-0000-0000-0000-000000000002",
    "email": "user@example.com",
    "role": "user",
    "status": "approved",
}


# Generator that returns a fixed answer.
class FixedGenerator:
    def __init__(self, generated: GeneratedAnswer):
        self.generated = generated

    def generate(self, question, passages):
        return self.generated


class RejectingVerifier:
    def verify(self, generated, passages):
        return VerificationResult(verdict="rejected")


def use_pipeline(generator=None, verifier=None):
    app.dependency_overrides[get_pipeline] = lambda: Pipeline(
        FakeRetriever(),
        generator or StubGenerator(),
        verifier or AlwaysPassVerifier(),
    )


@pytest.fixture(autouse=True)
def clear_overrides(monkeypatch):
    use_pipeline()
    app.dependency_overrides[get_current_user] = lambda: USER
    monkeypatch.setattr(query, "save_query", lambda *args: None)
    yield
    app.dependency_overrides.clear()


def post(question: str, medical_disclaimer_accepted=True):
    return client.post(
        "/v1/query",
        json={
            "question": question,
            "medical_disclaimer_accepted": medical_disclaimer_accepted,
        },
    )


def test_answers_with_cited_sources():
    response = post("What is X?")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "answered"
    assert body["answer"]
    assert body["citations"] == [{"chunk_id": "fake:0000"}]
    assert [s["chunk"]["id"] for s in body["sources"]] == ["fake:0000"]


def test_saves_question_and_answer(monkeypatch):
    seen = {}
    monkeypatch.setattr(
        query,
        "save_query",
        lambda user_id, question, result: seen.update(
            user_id=user_id, question=question, result=result
        ),
    )

    response = post("What is X?")

    assert response.status_code == 200
    assert seen["user_id"] == USER["user_id"]
    assert seen["question"] == "What is X?"
    assert seen["result"].answer
    assert seen["result"].citations[0].chunk_id == "fake:0000"


def test_gets_only_current_users_history(monkeypatch):
    seen = {}
    expected = [{"query_id": "query-1", "sources": []}]

    def fake_history(user_id):
        seen["user_id"] = user_id
        return expected

    monkeypatch.setattr(query, "get_query_history", fake_history)
    response = client.get("/v1/queries")

    assert response.status_code == 200
    assert response.json() == expected
    assert seen["user_id"] == USER["user_id"]


def test_short_question_is_rejected():
    assert post("hi").status_code == 422


def test_query_requires_medical_disclaimer_acceptance():
    response = post("What is X?", medical_disclaimer_accepted=False)

    assert response.status_code == 422


def test_no_passages_is_insufficient():
    response = post("an unknown topic")

    assert response.status_code == 200
    assert response.json() == INSUFFICIENT


@pytest.mark.parametrize("cited", [["fake:9999"], []])
def test_bad_citations_are_insufficient(cited):
    use_pipeline(
        generator=FixedGenerator(
            GeneratedAnswer(text="A.", cited_chunk_ids=cited)
        )
    )

    assert post("What is X?").json() == INSUFFICIENT


def test_rejected_by_verifier_is_insufficient():
    use_pipeline(verifier=RejectingVerifier())

    assert post("What is X?").json() == {
        **INSUFFICIENT,
        "message": NLI_REJECTED_MESSAGE,
    }


def test_duplicate_citations_are_removed_in_order():
    use_pipeline(
        generator=FixedGenerator(
            GeneratedAnswer(
                text="Answer.",
                cited_chunk_ids=["fake:0002", "fake:0000", "fake:0002"],
            )
        )
    )

    body = post("What is X?").json()

    assert body["citations"] == [
        {"chunk_id": "fake:0002"},
        {"chunk_id": "fake:0000"},
    ]
    assert [s["chunk"]["id"] for s in body["sources"]] == [
        "fake:0002",
        "fake:0000",
    ]
