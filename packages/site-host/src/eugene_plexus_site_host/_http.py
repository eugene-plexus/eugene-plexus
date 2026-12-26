"""Canonical shared module alias (`eugene_plexus_common._http`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common._http as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common._http import _CONTEXT as _CONTEXT
    from eugene_plexus_common._http import _KEEPALIVE_SECONDS as _KEEPALIVE_SECONDS
    from eugene_plexus_common._http import _LOCK as _LOCK
    from eugene_plexus_common._http import _SHARED as _SHARED
    from eugene_plexus_common._http import _TABLE_RECHECK_SECONDS as _TABLE_RECHECK_SECONDS
    from eugene_plexus_common._http import EMPTY_TABLE as EMPTY_TABLE
    from eugene_plexus_common._http import MACHINE_PINS_ENV as MACHINE_PINS_ENV
    from eugene_plexus_common._http import NO_TABLE as NO_TABLE
    from eugene_plexus_common._http import Any as Any
    from eugene_plexus_common._http import EgressTokenGuardTransport as EgressTokenGuardTransport
    from eugene_plexus_common._http import MachineRefused as MachineRefused
    from eugene_plexus_common._http import MachineTable as MachineTable
    from eugene_plexus_common._http import MachineTransport as MachineTransport
    from eugene_plexus_common._http import PinRefused as PinRefused
    from eugene_plexus_common._http import (
        SyncEgressTokenGuardTransport as SyncEgressTokenGuardTransport,
    )
    from eugene_plexus_common._http import SyncMachineTransport as SyncMachineTransport
    from eugene_plexus_common._http import TableSource as TableSource
    from eugene_plexus_common._http import _egress_token_guard as _egress_token_guard
    from eugene_plexus_common._http import _eugene_token as _eugene_token
    from eugene_plexus_common._http import _is_loopback as _is_loopback
    from eugene_plexus_common._http import _machine_options as _machine_options
    from eugene_plexus_common._http import _machine_transport as _machine_transport
    from eugene_plexus_common._http import _mt as _mt
    from eugene_plexus_common._http import _origin as _origin
    from eugene_plexus_common._http import _route as _route
    from eugene_plexus_common._http import aclose_shared as aclose_shared
    from eugene_plexus_common._http import annotations as annotations
    from eugene_plexus_common._http import client_for as client_for
    from eugene_plexus_common._http import egress_client as egress_client
    from eugene_plexus_common._http import internal_client as internal_client
    from eugene_plexus_common._http import is_internal as is_internal
    from eugene_plexus_common._http import log as log
    from eugene_plexus_common._http import machine_named as machine_named
    from eugene_plexus_common._http import machine_pinned as machine_pinned
    from eugene_plexus_common._http import machine_required as machine_required
    from eugene_plexus_common._http import machine_route as machine_route
    from eugene_plexus_common._http import machine_table as machine_table
    from eugene_plexus_common._http import parse_machine_table as parse_machine_table
    from eugene_plexus_common._http import refused_pin as refused_pin
    from eugene_plexus_common._http import reset_shared as reset_shared
    from eugene_plexus_common._http import set_machine_table as set_machine_table
    from eugene_plexus_common._http import set_shared_client as set_shared_client
    from eugene_plexus_common._http import shared_internal_client as shared_internal_client
    from eugene_plexus_common._http import spki_pin as spki_pin
    from eugene_plexus_common._http import ssl_context as ssl_context
    from eugene_plexus_common._http import sync_client_for as sync_client_for
    from eugene_plexus_common._http import urlsplit as urlsplit
else:
    sys.modules[__name__] = _canonical
