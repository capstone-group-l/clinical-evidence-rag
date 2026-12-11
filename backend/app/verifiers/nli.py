import logging
import re

from pydantic import BaseModel

from app.rerankers.crossencoder import log_truncated
from app.schemas import GeneratedAnswer, RetrievedPassage, VerificationResult

logger = logging.getLogger(__name__)
MODEL_NAME = "cross-encoder/nli-deberta-v3-base"
MAX_LENGTH = 512
SUPPORTED_THRESHOLD = 0.8
WARNING_THRESHOLD = 0.5


class PassageScores(BaseModel):
    chunk_id: str
    entailment: float
    neutral: float
    contradiction: float
    retrieval_score: float


def split_into_sentences(text: str) -> list[str]:
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    results = []
    for sentence in sentences:
        if sentence:
            results.append(sentence)
    return results


# Judge a claim based on NLI scores to determine if it is supported,
# warning, or rejected
def judge_claim(
    passage_scores: list[PassageScores], cited_chunk_ids: list[str]
) -> str:
    supporting = []
    for s in passage_scores:
        if s.entailment > s.contradiction:
            supporting.append(s)
    if not supporting:
        return "rejected"

    best_support = max(supporting, key=lambda s: s.entailment)
    if best_support.entailment < WARNING_THRESHOLD:
        return "rejected"
    if best_support.entailment < SUPPORTED_THRESHOLD:
        verdict = "warning"
    else:
        verdict = "supported"

    contradicting = []
    for s in passage_scores:
        if s.contradiction > s.entailment and s.contradiction > s.neutral:
            contradicting.append(s)
    if contradicting:
        strongest_contradiction = max(
            contradicting, key=lambda s: s.retrieval_score
        )
        support_score = best_support.retrieval_score
        if support_score > strongest_contradiction.retrieval_score:
            return "warning"
        else:
            return "rejected"

    neutral_cited = []
    for s in passage_scores:
        if s.chunk_id in cited_chunk_ids:
            if s.neutral > s.entailment and s.neutral > s.contradiction:
                neutral_cited.append(s)
    if neutral_cited:
        return "warning"

    return verdict


def combine_verdicts(verdicts: list[str]) -> str:
    if "rejected" in verdicts:
        return "rejected"
    if "warning" in verdicts:
        return "warning"
    return "supported"


class NLIVerifier:
    def __init__(self, model_name=MODEL_NAME, max_length=MAX_LENGTH):
        import torch
        from transformers import (
            AutoModelForSequenceClassification,
            AutoTokenizer,
        )

        self.torch = torch
        self.tokenizer = AutoTokenizer.from_pretrained(model_name)
        self.model = AutoModelForSequenceClassification.from_pretrained(
            model_name
        )
        self.model.eval()
        self.max_length = max_length
        self.label_positions = {
            label.lower(): position
            for position, label in self.model.config.id2label.items()
        }

    # Scoore each claim against the retrieved chunks
    def score_claim(
        self, claim: str, passages: list[RetrievedPassage]
    ) -> list[PassageScores]:
        pairs = [[p.chunk.text, claim] for p in passages]

        full = self.tokenizer(pairs, truncation=False, verbose=False)
        log_truncated(
            passages,
            [len(ids) for ids in full["input_ids"]],
            self.max_length,
        )

        encoded = self.tokenizer(
            pairs,
            truncation="only_first",
            padding=True,
            return_tensors="pt",
            max_length=self.max_length,
        )
        with self.torch.inference_mode():
            logits = self.model(**encoded).logits
            probabilities = self.torch.softmax(logits, dim=-1).tolist()

        results = []
        for passage, row in zip(passages, probabilities):
            scores = PassageScores(
                chunk_id=passage.chunk.id,
                entailment=row[self.label_positions["entailment"]],
                neutral=row[self.label_positions["neutral"]],
                contradiction=row[self.label_positions["contradiction"]],
                retrieval_score=passage.score,
            )
            logger.info(
                "NLI claim=%r chunk=%s entail=%.3f neutral=%.3f contra=%.3f",
                claim,
                scores.chunk_id,
                scores.entailment,
                scores.neutral,
                scores.contradiction,
            )
            results.append(scores)
        return results

    def verify(
        self, generated: GeneratedAnswer, passages: list[RetrievedPassage]
    ) -> VerificationResult:
        claims = split_into_sentences(generated.text)
        if not claims or not passages:
            return VerificationResult(verdict="rejected")

        verdicts = []
        for claim in claims:
            verdict = judge_claim(
                self.score_claim(claim, passages), generated.cited_chunk_ids
            )
            logger.info("NLI verdict=%s claim=%r", verdict, claim)
            verdicts.append(verdict)
        return VerificationResult(verdict=combine_verdicts(verdicts))
