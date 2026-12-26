"""Canonical shared module alias (`eugene_plexus_common.body_limit`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.body_limit as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.body_limit import MAX_BODY_BYTES as MAX_BODY_BYTES
    from eugene_plexus_common.body_limit import Any as Any
    from eugene_plexus_common.body_limit import ASGIApp as ASGIApp
    from eugene_plexus_common.body_limit import InferenceBodyLimit as InferenceBodyLimit
    from eugene_plexus_common.body_limit import JSONResponse as JSONResponse
    from eugene_plexus_common.body_limit import Message as Message
    from eugene_plexus_common.body_limit import Receive as Receive
    from eugene_plexus_common.body_limit import Scope as Scope
    from eugene_plexus_common.body_limit import Send as Send
    from eugene_plexus_common.body_limit import annotations as annotations
else:
    sys.modules[__name__] = _canonical
