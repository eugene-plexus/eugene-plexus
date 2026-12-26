"""Canonical shared module alias (`eugene_plexus_common.security`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.security as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.security import ENVELOPE_ALG as ENVELOPE_ALG
    from eugene_plexus_common.security import Any as Any
    from eugene_plexus_common.security import Envelope as Envelope
    from eugene_plexus_common.security import annotations as annotations
    from eugene_plexus_common.security import dataclass as dataclass
    from eugene_plexus_common.security import is_envelope as is_envelope
    from eugene_plexus_common.security import open_envelope as open_envelope
    from eugene_plexus_common.security import seal as seal
else:
    sys.modules[__name__] = _canonical
