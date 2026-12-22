"""Unified CLI entry point for Eugene Plexus (`eugene` / `eugene-plexus`)."""

from __future__ import annotations

import sys


def main(argv: list[str] | None = None) -> int:
    from eugene_plexus_agent.__main__ import main as agent_main

    if argv is not None:
        sys.argv = [sys.argv[0], *argv]
    agent_main()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
