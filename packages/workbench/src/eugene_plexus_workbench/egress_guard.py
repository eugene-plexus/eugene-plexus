"""Canonical shared module alias (`eugene_plexus_common.egress_guard`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.egress_guard as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.egress_guard import (
        ALLOWED as ALLOWED,
        AddressRefused as AddressRefused,
        Any as Any,
        Awaitable as Awaitable,
        Callable as Callable,
        Collection as Collection,
        EUGENE_DEFAULT_PORTS as EUGENE_DEFAULT_PORTS,
        GuardedBackend as GuardedBackend,
        IPAddress as IPAddress,
        Iterable as Iterable,
        Resolver as Resolver,
        _METADATA as _METADATA,
        _NAT64 as _NAT64,
        _carried as _carried,
        _plain_kind as _plain_kind,
        annotations as annotations,
        check_addresses as check_addresses,
        classify as classify,
        refusal as refusal,
        refused_reason as refused_reason,
        resolve as resolve,
    )
else:
    sys.modules[__name__] = _canonical
