"""Canonical shared module alias (`eugene_plexus_common._machine_transport`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common._machine_transport as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common._machine_transport import _HELD_BACK_LOGGED as _HELD_BACK_LOGGED
    from eugene_plexus_common._machine_transport import _INPROC_APPS as _INPROC_APPS
    from eugene_plexus_common._machine_transport import (
        _LOCAL_ORIGIN_PROVIDERS as _LOCAL_ORIGIN_PROVIDERS,
    )
    from eugene_plexus_common._machine_transport import (
        _LOCAL_RUNTIME_RESOLVERS as _LOCAL_RUNTIME_RESOLVERS,
    )
    from eugene_plexus_common._machine_transport import _LOCK as _LOCK
    from eugene_plexus_common._machine_transport import _MACHINE_CONTEXT as _MACHINE_CONTEXT
    from eugene_plexus_common._machine_transport import _REFUSAL_LOG_SECONDS as _REFUSAL_LOG_SECONDS
    from eugene_plexus_common._machine_transport import _REFUSALS_LOGGED as _REFUSALS_LOGGED
    from eugene_plexus_common._machine_transport import _TABLE_CHECKED as _TABLE_CHECKED
    from eugene_plexus_common._machine_transport import _TABLE_FILE as _TABLE_FILE
    from eugene_plexus_common._machine_transport import _TABLE_FROM_FILE as _TABLE_FROM_FILE
    from eugene_plexus_common._machine_transport import _TABLE_OVERRIDE as _TABLE_OVERRIDE
    from eugene_plexus_common._machine_transport import (
        _TABLE_RECHECK_SECONDS as _TABLE_RECHECK_SECONDS,
    )
    from eugene_plexus_common._machine_transport import EMPTY_TABLE as EMPTY_TABLE
    from eugene_plexus_common._machine_transport import MACHINE_PINS_ENV as MACHINE_PINS_ENV
    from eugene_plexus_common._machine_transport import NO_TABLE as NO_TABLE
    from eugene_plexus_common._machine_transport import Any as Any
    from eugene_plexus_common._machine_transport import Callable as Callable
    from eugene_plexus_common._machine_transport import (
        EgressTokenGuardTransport as EgressTokenGuardTransport,
    )
    from eugene_plexus_common._machine_transport import Iterable as Iterable
    from eugene_plexus_common._machine_transport import MachineRefused as MachineRefused
    from eugene_plexus_common._machine_transport import MachineTable as MachineTable
    from eugene_plexus_common._machine_transport import MachineTransport as MachineTransport
    from eugene_plexus_common._machine_transport import PinRefused as PinRefused
    from eugene_plexus_common._machine_transport import (
        SyncEgressTokenGuardTransport as SyncEgressTokenGuardTransport,
    )
    from eugene_plexus_common._machine_transport import SyncMachineTransport as SyncMachineTransport
    from eugene_plexus_common._machine_transport import TableSource as TableSource
    from eugene_plexus_common._machine_transport import _check_pin as _check_pin
    from eugene_plexus_common._machine_transport import _egress_token_guard as _egress_token_guard
    from eugene_plexus_common._machine_transport import _eugene_token as _eugene_token
    from eugene_plexus_common._machine_transport import _host as _host
    from eugene_plexus_common._machine_transport import _hostport as _hostport
    from eugene_plexus_common._machine_transport import _is_loopback as _is_loopback
    from eugene_plexus_common._machine_transport import _log_held_back as _log_held_back
    from eugene_plexus_common._machine_transport import _loopback_origins as _loopback_origins
    from eugene_plexus_common._machine_transport import _machine_context as _machine_context
    from eugene_plexus_common._machine_transport import _machine_options as _machine_options
    from eugene_plexus_common._machine_transport import _machine_transport as _machine_transport
    from eugene_plexus_common._machine_transport import _origin as _origin
    from eugene_plexus_common._machine_transport import _PinnedBackend as _PinnedBackend
    from eugene_plexus_common._machine_transport import _PinnedStream as _PinnedStream
    from eugene_plexus_common._machine_transport import (
        _plain_refusal_message as _plain_refusal_message,
    )
    from eugene_plexus_common._machine_transport import _pool_options as _pool_options
    from eugene_plexus_common._machine_transport import _route as _route
    from eugene_plexus_common._machine_transport import _SyncPinnedBackend as _SyncPinnedBackend
    from eugene_plexus_common._machine_transport import _SyncPinnedStream as _SyncPinnedStream
    from eugene_plexus_common._machine_transport import (
        _with_registered_locals as _with_registered_locals,
    )
    from eugene_plexus_common._machine_transport import annotations as annotations
    from eugene_plexus_common._machine_transport import clear_inproc_apps as clear_inproc_apps
    from eugene_plexus_common._machine_transport import dataclass as dataclass
    from eugene_plexus_common._machine_transport import field as field
    from eugene_plexus_common._machine_transport import get_inproc_transport as get_inproc_transport
    from eugene_plexus_common._machine_transport import log as log
    from eugene_plexus_common._machine_transport import machine_named as machine_named
    from eugene_plexus_common._machine_transport import machine_pinned as machine_pinned
    from eugene_plexus_common._machine_transport import machine_required as machine_required
    from eugene_plexus_common._machine_transport import machine_route as machine_route
    from eugene_plexus_common._machine_transport import machine_table as machine_table
    from eugene_plexus_common._machine_transport import parse_machine_table as parse_machine_table
    from eugene_plexus_common._machine_transport import refused_pin as refused_pin
    from eugene_plexus_common._machine_transport import register_inproc_app as register_inproc_app
    from eugene_plexus_common._machine_transport import (
        register_local_machine_origins as register_local_machine_origins,
    )
    from eugene_plexus_common._machine_transport import (
        register_local_runtime_resolver as register_local_runtime_resolver,
    )
    from eugene_plexus_common._machine_transport import (
        resolve_local_runtime as resolve_local_runtime,
    )
    from eugene_plexus_common._machine_transport import set_machine_table as set_machine_table
    from eugene_plexus_common._machine_transport import spki_pin as spki_pin
    from eugene_plexus_common._machine_transport import (
        unregister_inproc_app as unregister_inproc_app,
    )
    from eugene_plexus_common._machine_transport import (
        unregister_local_machine_origins as unregister_local_machine_origins,
    )
    from eugene_plexus_common._machine_transport import (
        unregister_local_runtime_resolver as unregister_local_runtime_resolver,
    )
    from eugene_plexus_common._machine_transport import urlsplit as urlsplit
else:
    sys.modules[__name__] = _canonical
