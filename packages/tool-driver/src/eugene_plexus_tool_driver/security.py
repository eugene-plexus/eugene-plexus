"""Canonical shared module alias (`eugene_plexus_common.security`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.security as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.security import (
        Any as Any,
        ENVELOPE_ALG as ENVELOPE_ALG,
        Envelope as Envelope,
        annotations as annotations,
        dataclass as dataclass,
        is_envelope as is_envelope,
        open_envelope as open_envelope,
        seal as seal,
    )
else:
    sys.modules[__name__] = _canonical
