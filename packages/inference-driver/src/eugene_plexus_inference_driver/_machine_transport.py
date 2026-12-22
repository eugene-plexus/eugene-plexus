"""Canonical shared module alias (`eugene_plexus_common._machine_transport`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common._machine_transport as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common._machine_transport import (
        Any as Any,
        Callable as Callable,
        EMPTY_TABLE as EMPTY_TABLE,
        EgressTokenGuardTransport as EgressTokenGuardTransport,
        MACHINE_PINS_ENV as MACHINE_PINS_ENV,
        MachineRefused as MachineRefused,
        MachineTable as MachineTable,
        MachineTransport as MachineTransport,
        NO_TABLE as NO_TABLE,
        PinRefused as PinRefused,
        SyncEgressTokenGuardTransport as SyncEgressTokenGuardTransport,
        SyncMachineTransport as SyncMachineTransport,
        TableSource as TableSource,
        _HELD_BACK_LOGGED as _HELD_BACK_LOGGED,
        _LOCK as _LOCK,
        _MACHINE_CONTEXT as _MACHINE_CONTEXT,
        _PinnedBackend as _PinnedBackend,
        _PinnedStream as _PinnedStream,
        _REFUSALS_LOGGED as _REFUSALS_LOGGED,
        _REFUSAL_LOG_SECONDS as _REFUSAL_LOG_SECONDS,
        _SyncPinnedBackend as _SyncPinnedBackend,
        _SyncPinnedStream as _SyncPinnedStream,
        _TABLE_CHECKED as _TABLE_CHECKED,
        _TABLE_FILE as _TABLE_FILE,
        _TABLE_FROM_FILE as _TABLE_FROM_FILE,
        _TABLE_OVERRIDE as _TABLE_OVERRIDE,
        _TABLE_RECHECK_SECONDS as _TABLE_RECHECK_SECONDS,
        _check_pin as _check_pin,
        _egress_token_guard as _egress_token_guard,
        _eugene_token as _eugene_token,
        _host as _host,
        _hostport as _hostport,
        _is_loopback as _is_loopback,
        _log_held_back as _log_held_back,
        _machine_context as _machine_context,
        _machine_options as _machine_options,
        _machine_transport as _machine_transport,
        _origin as _origin,
        _plain_refusal_message as _plain_refusal_message,
        _pool_options as _pool_options,
        _route as _route,
        annotations as annotations,
        dataclass as dataclass,
        field as field,
        log as log,
        machine_named as machine_named,
        machine_pinned as machine_pinned,
        machine_required as machine_required,
        machine_route as machine_route,
        machine_table as machine_table,
        parse_machine_table as parse_machine_table,
        refused_pin as refused_pin,
        set_machine_table as set_machine_table,
        spki_pin as spki_pin,
        urlsplit as urlsplit,
    )
else:
    sys.modules[__name__] = _canonical
