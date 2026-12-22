"""Canonical shared module alias (`eugene_plexus_common.body_limit`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.body_limit as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.body_limit import (
        ASGIApp as ASGIApp,
        Any as Any,
        InferenceBodyLimit as InferenceBodyLimit,
        JSONResponse as JSONResponse,
        MAX_BODY_BYTES as MAX_BODY_BYTES,
        Message as Message,
        Receive as Receive,
        Scope as Scope,
        Send as Send,
        annotations as annotations,
    )
else:
    sys.modules[__name__] = _canonical
