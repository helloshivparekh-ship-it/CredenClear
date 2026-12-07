import argparse
import json
import os
import time
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai.errors import APIError

from coi_parser import COIExtraction, parse_coi

load_dotenv()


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


def _needs_prefill(expected: dict, overwrite: bool) -> bool:
    if overwrite:
        return True
    if not expected:
        return True
    return all(v is None for v in expected.values())


def _is_503(err: Exception) -> bool:
    msg = str(err).upper()
    return "503" in msg or "UNAVAILABLE" in msg or "HIGH DEMAND" in msg


def prefill(
    labels_path: Path,
    model: str | None = None,
    split: str | None = None,
    overwrite: bool = False,
    delay: float = 1.5,
) -> None:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is required in .env or environment.")
    client = genai.Client(api_key=api_key)

    if not labels_path.exists():
        raise FileNotFoundError(f"Labels file not found: {labels_path}")

    rows = [
        json.loads(line)
        for line in labels_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]

    updated_count = 0
    skipped_count = 0
    failed_count = 0

    for idx, row in enumerate(rows):
        pdf_path = row.get("pdf_path", "")
        row_split = row.get("split")
        expected = row.get("expected") or {}

        if split and row_split != split:
            continue

        if not _needs_prefill(expected, overwrite=overwrite):
            skipped_count += 1
            continue

        if not Path(pdf_path).exists():
            print(f"[SKIP] Missing PDF on disk: {pdf_path}")
            failed_count += 1
            continue

        print(f"[{idx + 1}/{len(rows)}] Extracting draft labels from {Path(pdf_path).name}...")
        try:
            parsed = parse_coi(client, pdf_path, primary_model=model)
            row["expected"] = _flatten_prediction(parsed)
            updated_count += 1

            # Save progress incrementally after each PDF
            labels_path.write_text(
                "\n".join(json.dumps(r) for r in rows) + "\n",
                encoding="utf-8",
            )
        except APIError as err:
            failed_count += 1
            if _is_503(err):
                print(f"[503] High demand on {Path(pdf_path).name}; leaving as-is for retry.")
            else:
                print(f"[APIError] {Path(pdf_path).name}: {err}")
        except Exception as err:
            failed_count += 1
            print(f"[ERROR] {Path(pdf_path).name}: {err}")

        if delay > 0:
            time.sleep(delay)

    print(
        f"\nDone. Prefilled={updated_count}, KeptExisting={skipped_count}, Failed={failed_count}"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Pre-fill dataset/labels.jsonl expected values using Gemini predictions."
    )
    parser.add_argument("--labels", type=Path, default=Path("dataset/labels.jsonl"))
    parser.add_argument("--model", type=str, default=None, help="Gemini model override")
    parser.add_argument("--split", type=str, default=None, help="Optional filter: train or val")
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Overwrite entries that already have non-null expected fields",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=1.5,
        help="Seconds to pause between PDFs to reduce 503 spikes",
    )
    args = parser.parse_args()

    prefill(
        labels_path=args.labels,
        model=args.model,
        split=args.split,
        overwrite=args.overwrite,
        delay=args.delay,
    )