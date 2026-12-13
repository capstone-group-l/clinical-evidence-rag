import pytest
from app.schemas import Chunk, GeneratedAnswer, RetrievedPassage
from app.verifiers.nli import (
    PassageScores,
    combine_verdicts,
    judge_claim,
    split_into_sentences,
)


def scores(
    chunk_id: str,
    entailment: float,
    neutral: float,
    contradiction: float,
    retrieval_score: float = 1.0,
) -> PassageScores:
    return PassageScores(
        chunk_id=chunk_id,
        entailment=entailment,
        neutral=neutral,
        contradiction=contradiction,
        retrieval_score=retrieval_score,
    )


def make_passage(i: int, text: str) -> RetrievedPassage:
    chunk = Chunk(
        id=f"doc:{i:04d}",
        document_id="doc",
        title="Example",
        text=text,
        position=i,
    )
    return RetrievedPassage(chunk=chunk, score=1.0)


@pytest.fixture(scope="module")
def verifier():
    pytest.importorskip("torch")
    pytest.importorskip("transformers")
    from app.verifiers.nli import NLIVerifier

    return NLIVerifier()


def test_split_into_sentences():
    assert split_into_sentences("A. B! C?") == ["A.", "B!", "C?"]


def test_strong_entailment_is_supported():
    passage_scores = [scores("a", 0.9, 0.05, 0.05)]
    assert judge_claim(passage_scores, ["a"]) == "supported"


def test_medium_entailment_is_warning():
    passage_scores = [scores("a", 0.65, 0.3, 0.05)]
    assert judge_claim(passage_scores, ["a"]) == "warning"


def test_weak_entailment_is_rejected():
    passage_scores = [scores("a", 0.3, 0.65, 0.05)]
    assert judge_claim(passage_scores, ["a"]) == "rejected"


def test_contradicting_passage_does_not_override_support():
    passage_scores = [
        scores("a", 0.9, 0.05, 0.05, retrieval_score=1.0),
        scores("b", 0.05, 0.05, 0.9, retrieval_score=5.0),
    ]
    assert judge_claim(passage_scores, ["a", "b"]) == "supported"


def test_other_cited_passage_neutral_is_still_supported():
    passage_scores = [
        scores("a", 0.9, 0.05, 0.05),
        scores("b", 0.1, 0.85, 0.05),
    ]
    assert judge_claim(passage_scores, ["a", "b"]) == "supported"


@pytest.mark.parametrize(
    "verdicts, expected",
    [
        (["supported", "supported"], "supported"),
        (["supported", "warning"], "warning"),
        (["warning", "rejected"], "rejected"),
    ],
)
def test_combine_verdicts_worst_wins(verdicts, expected):
    assert combine_verdicts(verdicts) == expected


def test_verify_supports_and_rejects(verifier):
    passages = [
        make_passage(
            0, "Metformin significantly lowered HbA1c in type 2 diabetes."
        )
    ]

    supported = verifier.verify(
        GeneratedAnswer(
            text="Metformin lowered HbA1c.", cited_chunk_ids=["doc:0000"]
        ),
        passages,
    )
    contradicted = verifier.verify(
        GeneratedAnswer(
            text="Metformin raised HbA1c.", cited_chunk_ids=["doc:0000"]
        ),
        passages,
    )

    assert supported.verdict != "rejected"
    assert contradicted.verdict == "rejected"
