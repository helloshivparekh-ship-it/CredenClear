import argparse
import time
import json
import os
from pathlib import Path

from dotenv import load_dotenv
from google import genai

from coi_parser import COIExtraction, parse_coi

load_dotenv()


def _normalize(val):
    if isinstance(val, str):
        return " ".join(val.strip().lower().split())
    return val


def _flatten_prediction(parsed: COIExtraction) -> dict:
    gl = parsed.general_liability
    al = parsed.automobile_liability
    return {
        "producer_name": parsed.producer_name,
        "insured_name": parsed.insured_name,
        "certificate_holder": parsed.certificate_holder,
        "gl_policy_number": gl.policy_number if gl else None,
        "gl_expiration_date": (
            (gl.expiration_date or parsed.gl_expiration_date)
            if gl
            else parsed.gl_expiration_date
        ),
        "gl_limit_summary": gl.limit_summary if gl else None,
        "al_policy_number": al.policy_number if al else None,
        "al_expiration_date": al.expiration_date if al else None,
        "al_limit_summary": (
            (al.combined_single_limit or al.limit_summary) if al else None
        ),
    }


def evaluate(labels_path: Path, split: str | None = None, model: str | None = None) -> None:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is required.")
    client = genai.Client(api_key=api_key)

    rows = [
        json.loads(line)
        for line in labels_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    if split:
        rows = [r for r in rows if r.get("split") == split]

    field_totals: dict[str, int] = {}
    field_correct: dict[str, int] = {}

    for row in rows:
        pdf_path = row["pdf_path"]
        expected = row.get("expected", {})
        parsed = parse_coi(client, pdf_path, primary_model=model)
        actual = _flatten_prediction(parsed)

        for key, exp_val in expected.items():
            field_totals[key] = field_totals.get(key, 0) + 1
            field_correct[key] = field_correct.get(key, 0)
            if _normalize(actual.get(key)) == _normalize(exp_val):
                field_correct[key] += 1
            else:
                print(
                    f"[{Path(pdf_path).name}] {key}: expected={exp_val!r} | got={actual.get(key)!r}"
                )

    print("\n--- Field Accuracy Summary ---")
    total_checks = 0
    total_hits = 0
    for key in field_totals:
        hits = field_correct[key]
        cnt = field_totals[key]
        total_checks += cnt
        total_hits += hits
        pct = (hits / cnt * 100) if cnt else 0.0
        print(f"{key:22s}: {hits}/{cnt} ({pct:.1f}%)")

    overall_pct = (total_hits / total_checks * 100) if total_checks else 0.0
    print(f"\nOverall Field Accuracy: {total_hits}/{total_checks} ({overall_pct:.1f}%)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Evaluate COI parser against labeled PDFs.")
    parser.add_argument("--labels", type=Path, default=Path("dataset/labels.jsonl"))
    parser.add_argument("--split", type=str, default=None, help="Optional split filter (e.g. train or val)")
    parser.add_argument("--model", type=str, default=None, help="Optional model override")
    args = parser.parse_args()
    evaluate(args.labels, split=args.split, model=args.model)