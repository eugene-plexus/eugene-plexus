"""Canonical shared module alias (`eugene_plexus_common._private_files`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common._private_files as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common._private_files import _FLAGS as _FLAGS
    from eugene_plexus_common._private_files import _O_BINARY as _O_BINARY
    from eugene_plexus_common._private_files import PRIVATE_MODE as PRIVATE_MODE
    from eugene_plexus_common._private_files import Path as Path
    from eugene_plexus_common._private_files import annotations as annotations
    from eugene_plexus_common._private_files import write_private as write_private
    from eugene_plexus_common._private_files import write_private_text as write_private_text
else:
    sys.modules[__name__] = _canonical
