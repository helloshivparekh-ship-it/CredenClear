import argparse
import json
from pathlib import Path


DEFAULT_LABEL_TEMPLATE = {
    "producer_name": None,
    "insured_name": None,
    "certificate_holder": None,
    "gl_policy_number": None,
    "gl_expiration_date": None,
    "gl_limit_summary": None,
    "al_policy_number": None,
    "al_expiration_date": None,
    "al_limit_summary": None,
}


def init_labels(pdf_dir: Path, labels_path: Path) -> None:
    labels_path.parent.mkdir(parents=True, exist_ok=True)
    existing: dict[str, dict] = {}
    if labels_path.exists():
        for line in labels_path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                row = json.loads(line)
                existing[row["pdf_path"]] = row

    pdfs = sorted(pdf_dir.glob("*.pdf"))
    rows = []
    for pdf in pdfs:
        rel = str(pdf.as_posix())
        if rel in existing:
            rows.append(existing[rel])
        else:
            rows.append(
                {
                    "pdf_path": rel,
                    "split": "train",
                    "expected": dict(DEFAULT_LABEL_TEMPLATE),
                }
            )

    labels_path.write_text(
        "\n".join(json.dumps(r) for r in rows) + ("\n" if rows else ""),
        encoding="utf-8",
    )
    print(f"Wrote {len(rows)} entries to {labels_path}")


def split_dataset(labels_path: Path, val_ratio: float = 0.2) -> None:
    rows = [
        json.loads(line)
        for line in labels_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    val_count = max(1, int(len(rows) * val_ratio)) if len(rows) > 1 else 0
    for idx, row in enumerate(rows):
        row["split"] = "val" if idx >= len(rows) - val_count else "train"

    labels_path.write_text(
        "\n".join(json.dumps(r) for r in rows) + ("\n" if rows else ""),
        encoding="utf-8",
    )
    print(f"Updated splits across {len(rows)} records (val_count={val_count})")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Prepare COI dataset labels and splits.")
    parser.add_argument("--pdf-dir", type=Path, default=Path("dataset/pdfs"))
    parser.add_argument("--labels", type=Path, default=Path("dataset/labels.jsonl"))
    parser.add_argument("--split", action="store_true", help="Assign train/val splits")
    parser.add_argument("--val-ratio", type=float, default=0.2)
    args = parser.parse_args()

    init_labels(args.pdf_dir, args.labels)
    if args.split:
        split_dataset(args.labels, args.val_ratio)