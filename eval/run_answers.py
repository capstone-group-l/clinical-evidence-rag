import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app.config import Settings
from app.pipeline import build_pipeline
from app.validation import validate_citation_ids
from run_retrieval import ROOT, load_questions

ANSWER_RUNS_DIR = ROOT / "eval" / "answer_runs"


def yes_no(value):
    if value:
        return "yes"
    return "no"


def answer_question(pipeline, question):
    passages = pipeline.retriever.retrieve(question["question"])

    retrieved_ids = []
    for passage in passages:
        retrieved_ids.append(passage.chunk.id)

    result = {
        "id": question["id"],
        "answerable": question["answerable"],
        "status": "insufficient_evidence",
        "retrieved_ids": retrieved_ids,
        "cited_ids": [],
        "all_cited_retrieved": False,
    }

    if not passages:
        return result

    generated = pipeline.generator.generate(question["question"], passages)

    # Remove duplicates
    cited_ids = list(dict.fromkeys(generated.cited_chunk_ids))
    result["cited_ids"] = cited_ids

    if cited_ids:
        all_retrieved = True
        for chunk_id in cited_ids:
            if chunk_id not in retrieved_ids:
                all_retrieved = False
                break
        result["all_cited_retrieved"] = all_retrieved

    problems = validate_citation_ids(generated, passages)
    if problems:
        return result
    if not pipeline.verifier.verify(generated, passages):
        return result

    result["status"] = "answered"
    return result


def print_row(result):
    if result["cited_ids"]:
        all_cited = yes_no(result["all_cited_retrieved"])
    else:
        all_cited = "-"
    print(
        f"{result['id']:<6}"
        f"{yes_no(result['answerable']):<12}"
        f"{result['status']:<23}"
        f"{len(result['cited_ids']):<7}"
        f"{all_cited}"
    )


def percent(part, total):
    if total == 0:
        return 0.0
    return 100 * part / total


def print_summary(results):
    answerable_total = 0
    answerable_answered = 0
    unanswerable_total = 0
    unanswerable_refused = 0
    answered_total = 0
    answered_all_cited = 0
    cited_outside = 0
    errors = 0

    for result in results:
        if result["status"] == "error":
            errors += 1

        if result["answerable"]:
            answerable_total += 1
            if result["status"] == "answered":
                answerable_answered += 1
        else:
            unanswerable_total += 1
            if result["status"] == "insufficient_evidence":
                unanswerable_refused += 1

        if result["status"] == "answered":
            answered_total += 1
            if result["all_cited_retrieved"]:
                answered_all_cited += 1

        if result["cited_ids"] and not result["all_cited_retrieved"]:
            cited_outside += 1

    print()
    print("Summary")
    print(
        f"  answerable -> answered:                "
        f"{answerable_answered}/{answerable_total}  "
        f"({percent(answerable_answered, answerable_total):.1f}%)"
    )
    print(
        f"  unanswerable -> insufficient_evidence: "
        f"{unanswerable_refused}/{unanswerable_total}  "
        f"({percent(unanswerable_refused, unanswerable_total):.1f}%)"
    )
    print(
        f"  answered with all cited retrieved:     "
        f"{answered_all_cited}/{answered_total}"
    )
    print(
        f"  raw citations outside retrieval:       {cited_outside} questions"
    )
    print(f"  errors:                                {errors}")


def main():
    settings = Settings()

    # This run must use the real system, not the fakes
    if settings.retriever_mode == "fake":
        print("RETRIEVER_MODE is 'fake' in .env. Set a real retriever.")
        sys.exit(1)
    if settings.llm_mode == "stub":
        print("LLM_MODE is 'stub' in .env. Set LLM_MODE=openai.")
        sys.exit(1)

    print(
        f"Config: retriever={settings.retriever_mode} "
        f"rerank={settings.rerank_mode} "
        f"distance={settings.dense_distance} "
        f"llm={settings.llm_mode}"
    )

    pipeline = build_pipeline(settings)
    questions = load_questions()

    print(
        f"{'id':<6}{'answerable':<12}{'status':<23}{'cited':<7}"
        "all_cited_retrieved"
    )

    results = []
    for question in questions:
        start = time.perf_counter()
        try:
            result = answer_question(pipeline, question)
        except Exception as error:
            result = {
                "id": question["id"],
                "answerable": question["answerable"],
                "status": "error",
                "retrieved_ids": [],
                "cited_ids": [],
                "all_cited_retrieved": False,
                "error": str(error),
            }
        result["seconds"] = round(time.perf_counter() - start, 3)
        results.append(result)
        print_row(result)

    print_summary(results)

    ANSWER_RUNS_DIR.mkdir(parents=True, exist_ok=True)
    file_name = f"{settings.retriever_mode}_{settings.rerank_mode}.json"
    output_file = ANSWER_RUNS_DIR / file_name
    output_file.write_text(
        json.dumps(results, indent=2) + "\n", encoding="utf-8"
    )
    print(f"saved {output_file}")


if __name__ == "__main__":
    main()
