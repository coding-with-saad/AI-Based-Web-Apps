"""Idempotently seed clearly fictional demo technicians.

Demo entries are labeled `is_demo=true` and exposed with a fictional notice.
They are NOT real providers and claim no certification, availability, or price.

Usage (from `backend/`):

    python scripts/seed_demo_technicians.py --yes

The `--yes` flag is a deliberate confirmation because this writes to the
configured database. Never run it against production unless demo data is wanted.
"""

from __future__ import annotations

import sys
from pathlib import Path

# Allow `python scripts/seed_demo_technicians.py` from the backend directory.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.client import get_database
from app.repositories.technicians import TechnicianRepository
from app.services.technician_service import seed_demo_technicians


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if "--yes" not in args:
        print(
            "Refusing to write demo data without confirmation.\n"
            "Re-run with: python scripts/seed_demo_technicians.py --yes"
        )
        return 1

    database = get_database()
    print(f"Target database: {database.name}")
    documents = seed_demo_technicians(TechnicianRepository(database))
    print(
        f"Demo technicians ready: {len(documents)} "
        "(all marked is_demo=true and labeled fictional)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
