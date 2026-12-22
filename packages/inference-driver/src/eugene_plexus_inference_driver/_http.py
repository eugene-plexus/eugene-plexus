"""Canonical shared module alias (`eugene_plexus_common._http`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common._http as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common._http import (
        Any as Any,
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
        _CONTEXT as _CONTEXT,
        _KEEPALIVE_SECONDS as _KEEPALIVE_SECONDS,
        _LOCK as _LOCK,
        _SHARED as _SHARED,
        _TABLE_RECHECK_SECONDS as _TABLE_RECHECK_SECONDS,
        _egress_token_guard as _egress_token_guard,
        _eugene_token as _eugene_token,
        _is_loopback as _is_loopback,
        _machine_options as _machine_options,
        _machine_transport as _machine_transport,
        _mt as _mt,
        _origin as _origin,
        _route as _route,
        aclose_shared as aclose_shared,
        annotations as annotations,
        client_for as client_for,
        egress_client as egress_client,
        internal_client as internal_client,
        is_internal as is_internal,
        log as log,
        machine_named as machine_named,
        machine_pinned as machine_pinned,
        machine_required as machine_required,
        machine_route as machine_route,
        machine_table as machine_table,
        parse_machine_table as parse_machine_table,
        refused_pin as refused_pin,
        reset_shared as reset_shared,
        set_machine_table as set_machine_table,
        set_shared_client as set_shared_client,
        shared_internal_client as shared_internal_client,
        spki_pin as spki_pin,
        ssl_context as ssl_context,
        sync_client_for as sync_client_for,
        urlsplit as urlsplit,
    )
else:
    sys.modules[__name__] = _canonical
