"""Canonical shared module alias (`eugene_plexus_common.client_admission`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.client_admission as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.client_admission import (
        AdmissionClock as AdmissionClock,
        AdmissionRefusal as AdmissionRefusal,
        Any as Any,
        BANDS as BANDS,
        DEFAULT_BAND as DEFAULT_BAND,
        DEFAULT_MAX_QUEUED as DEFAULT_MAX_QUEUED,
        LEASE_SECONDS as LEASE_SECONDS,
        MAX_ENTRIES as MAX_ENTRIES,
        QUEUE_LIMITS as QUEUE_LIMITS,
        USAGE_LIMITS as USAGE_LIMITS,
        USAGE_MAXIMA as USAGE_MAXIMA,
        WINDOW_SECONDS as WINDOW_SECONDS,
        annotations as annotations,
        answered_limits as answered_limits,
        bound_policy as bound_policy,
        clean_buckets as clean_buckets,
        datetime as datetime,
        decide as decide,
        lineage_of as lineage_of,
        model_permitted as model_permitted,
        pattern_matches as pattern_matches,
        retired as retired,
        validate_allowances as validate_allowances,
        validate_ledger as validate_ledger,
        validate_limits as validate_limits,
    )
else:
    sys.modules[__name__] = _canonical
