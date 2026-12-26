"""Canonical shared module alias (`eugene_plexus_common.egress_guard`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.egress_guard as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.egress_guard import _METADATA as _METADATA
    from eugene_plexus_common.egress_guard import _NAT64 as _NAT64
    from eugene_plexus_common.egress_guard import ALLOWED as ALLOWED
    from eugene_plexus_common.egress_guard import EUGENE_DEFAULT_PORTS as EUGENE_DEFAULT_PORTS
    from eugene_plexus_common.egress_guard import GLOBAL as GLOBAL
    from eugene_plexus_common.egress_guard import LOOPBACK as LOOPBACK
    from eugene_plexus_common.egress_guard import NETWORK as NETWORK
    from eugene_plexus_common.egress_guard import NEVER as NEVER
    from eugene_plexus_common.egress_guard import AddressRefused as AddressRefused
    from eugene_plexus_common.egress_guard import Any as Any
    from eugene_plexus_common.egress_guard import Awaitable as Awaitable
    from eugene_plexus_common.egress_guard import Callable as Callable
    from eugene_plexus_common.egress_guard import Collection as Collection
    from eugene_plexus_common.egress_guard import GuardedBackend as GuardedBackend
    from eugene_plexus_common.egress_guard import IPAddress as IPAddress
    from eugene_plexus_common.egress_guard import Iterable as Iterable
    from eugene_plexus_common.egress_guard import Resolver as Resolver
    from eugene_plexus_common.egress_guard import _carried as _carried
    from eugene_plexus_common.egress_guard import _plain_kind as _plain_kind
    from eugene_plexus_common.egress_guard import annotations as annotations
    from eugene_plexus_common.egress_guard import check_addresses as check_addresses
    from eugene_plexus_common.egress_guard import classify as classify
    from eugene_plexus_common.egress_guard import refusal as refusal
    from eugene_plexus_common.egress_guard import refused_reason as refused_reason
    from eugene_plexus_common.egress_guard import resolve as resolve
else:
    sys.modules[__name__] = _canonical
