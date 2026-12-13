import logging
import re

from pydantic import BaseModel

from app.schemas import GeneratedAnswer, RetrievedPassage, VerificationResult

logger = logging.getLogger(__name__)
MODEL_NAME = "cross-encoder/nli-deberta-v3-base"
MAX_LENGTH = 512
SUPPORTED_THRESHOLD = 0.8
WARNING_THRESHOLD = 0.5
BATCH_SIZE = 32
WINDOW_SIZE = 3  # max sentences per premise
NO_SPLIT_AFTER = re.compile(r"\b(vs|e\.g|i\.e|et al)\.$", re.IGNORECASE)
# Citation ids like [PMC123:0004]
CITATION_ID = re.compile(r"\s*\[[^\[\]]*:\d{4}[^\[\]]*\]")


class PassageScores(BaseModel):
    chunk_id: str
    entailment: float
    neutral: float
    contradiction: float
    retrieval_score: float
    sentence: str = ""


# Avoid split on abbreviations and numbers
def should_join(previous: str, piece: str) -> bool:
    if NO_SPLIT_AFTER.search(previous):
        return True
    if piece[0].islower() or piece[0].isdigit():
        return True
    return False


def split_into_sentences(text: str) -> list[str]:
    pieces = re.split(r"(?<=[.!?])\s+", text.strip())
    results = []
    for piece in pieces:
        if not piece:
            continue
        if results and should_join(results[-1], piece):
            results[-1] = results[-1] + " " + piece
        else:
            results.append(piece)
    return results


def extract_claims(text: str) -> list[str]:
    return split_into_sentences(CITATION_ID.sub("", text))


# All runs of 1 to `size` consecutive sentences
def sentence_windows(text: str, size: int = WINDOW_SIZE) -> list[str]:
    sentences = split_into_sentences(text)
    if not sentences:
        return [text]
    windows = []
    for start in range(len(sentences)):
        for length in range(1, size + 1):
            if start + length > len(sentences):
                break
            windows.append(" ".join(sentences[start : start + length]))
    return windows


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

    # Warn if only uncited passages support it
    if not has_cited_support(passage_scores, cited_chunk_ids):
        return "warning"

    return verdict


def has_cited_support(
    passage_scores: list[PassageScores], cited_chunk_ids: list[str]
) -> bool:
    for s in passage_scores:
        if s.chunk_id not in cited_chunk_ids:
            continue
        if (
            s.entailment >= WARNING_THRESHOLD
            and s.entailment > s.contradiction
        ):
            return True
    return False


# Reject if half or more claims fail
def combine_verdicts(verdicts: list[str]) -> str:
    rejected = verdicts.count("rejected")
    passed = len(verdicts) - rejected
    if passed <= rejected:
        return "rejected"
    if rejected > 0 or "warning" in verdicts:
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
        # Use the GPU when available
        if torch.cuda.is_available():
            self.device = "cuda"
        else:
            self.device = "cpu"
        self.model.to(self.device)
        print(f"NLIVerifier device: {self.device}", flush=True)
        self.max_length = max_length
        self.label_positions = {
            label.lower(): position
            for position, label in self.model.config.id2label.items()
        }

    # Predict scores for a pair of premise and hypothesis
    def predict(self, pairs: list[list[str]]) -> list[list[float]]:
        probabilities = []
        for start in range(0, len(pairs), BATCH_SIZE):
            encoded = self.tokenizer(
                pairs[start : start + BATCH_SIZE],
                truncation="only_first",
                padding=True,
                return_tensors="pt",
                max_length=self.max_length,
            ).to(self.device)
            with self.torch.inference_mode():
                logits = self.model(**encoded).logits
                probabilities.extend(
                    self.torch.softmax(logits, dim=-1).tolist()
                )
        return probabilities

    def score_claim(
        self, claim: str, passages: list[RetrievedPassage]
    ) -> list[PassageScores]:
        pairs = []
        owners = []
        position = 0
        for passage in passages:
            for window in sentence_windows(passage.chunk.text):
                pairs.append([window, claim])
                owners.append(position)
            position += 1

        entail_at = self.label_positions["entailment"]
        best_rows = {}
        best_sentences = {}
        for owner, pair, row in zip(owners, pairs, self.predict(pairs)):
            if owner not in best_rows:
                best_rows[owner] = row
                best_sentences[owner] = pair[0]
            elif row[entail_at] > best_rows[owner][entail_at]:
                best_rows[owner] = row
                best_sentences[owner] = pair[0]

        results = []
        position = 0
        for passage in passages:
            row = best_rows[position]
            scores = PassageScores(
                chunk_id=passage.chunk.id,
                entailment=row[entail_at],
                neutral=row[self.label_positions["neutral"]],
                contradiction=row[self.label_positions["contradiction"]],
                retrieval_score=passage.score,
                sentence=best_sentences[position],
            )
            logger.info(
                "NLI claim=%r chunk=%s entail=%.3f neutral=%.3f contra=%.3f "
                "sentence=%r",
                claim,
                scores.chunk_id,
                scores.entailment,
                scores.neutral,
                scores.contradiction,
                scores.sentence,
            )
            results.append(scores)
            position += 1
        return results

    def verify(
        self, generated: GeneratedAnswer, passages: list[RetrievedPassage]
    ) -> VerificationResult:
        claims = extract_claims(generated.text)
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
