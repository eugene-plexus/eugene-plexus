"""Canonical shared module alias (`eugene_plexus_common._build`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common._build as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common._build import COMMIT as COMMIT
    from eugene_plexus_common._build import annotations as annotations
    from eugene_plexus_common._build import commit as commit
else:
    sys.modules[__name__] = _canonical
