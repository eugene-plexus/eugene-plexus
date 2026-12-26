"""Canonical shared module alias (`eugene_plexus_common.client_admission`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.client_admission as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.client_admission import BANDS as BANDS
    from eugene_plexus_common.client_admission import DEFAULT_BAND as DEFAULT_BAND
    from eugene_plexus_common.client_admission import DEFAULT_MAX_QUEUED as DEFAULT_MAX_QUEUED
    from eugene_plexus_common.client_admission import LEASE_SECONDS as LEASE_SECONDS
    from eugene_plexus_common.client_admission import MAX_ENTRIES as MAX_ENTRIES
    from eugene_plexus_common.client_admission import QUEUE_LIMITS as QUEUE_LIMITS
    from eugene_plexus_common.client_admission import USAGE_LIMITS as USAGE_LIMITS
    from eugene_plexus_common.client_admission import USAGE_MAXIMA as USAGE_MAXIMA
    from eugene_plexus_common.client_admission import WINDOW_SECONDS as WINDOW_SECONDS
    from eugene_plexus_common.client_admission import AdmissionClock as AdmissionClock
    from eugene_plexus_common.client_admission import AdmissionRefusal as AdmissionRefusal
    from eugene_plexus_common.client_admission import Any as Any
    from eugene_plexus_common.client_admission import annotations as annotations
    from eugene_plexus_common.client_admission import answered_limits as answered_limits
    from eugene_plexus_common.client_admission import bound_policy as bound_policy
    from eugene_plexus_common.client_admission import clean_buckets as clean_buckets
    from eugene_plexus_common.client_admission import datetime as datetime
    from eugene_plexus_common.client_admission import decide as decide
    from eugene_plexus_common.client_admission import lineage_of as lineage_of
    from eugene_plexus_common.client_admission import model_permitted as model_permitted
    from eugene_plexus_common.client_admission import pattern_matches as pattern_matches
    from eugene_plexus_common.client_admission import retired as retired
    from eugene_plexus_common.client_admission import validate_allowances as validate_allowances
    from eugene_plexus_common.client_admission import validate_ledger as validate_ledger
    from eugene_plexus_common.client_admission import validate_limits as validate_limits
else:
    sys.modules[__name__] = _canonical
