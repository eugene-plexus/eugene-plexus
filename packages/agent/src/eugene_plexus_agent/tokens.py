"""Canonical shared module alias (`eugene_plexus_common.tokens`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.tokens as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.tokens import _RESERVED_SUBJECTS as _RESERVED_SUBJECTS
    from eugene_plexus_common.tokens import ADMINISTRATION_TTL_SECONDS as ADMINISTRATION_TTL_SECONDS
    from eugene_plexus_common.tokens import (
        CONTROL_SERVICE_TTL_SECONDS as CONTROL_SERVICE_TTL_SECONDS,
    )
    from eugene_plexus_common.tokens import DAY as DAY
    from eugene_plexus_common.tokens import EXCHANGED_TTL_SECONDS as EXCHANGED_TTL_SECONDS
    from eugene_plexus_common.tokens import GRANT_AUTHORITY as GRANT_AUTHORITY
    from eugene_plexus_common.tokens import GRANT_FILES as GRANT_FILES
    from eugene_plexus_common.tokens import GRANT_GATEWAY as GRANT_GATEWAY
    from eugene_plexus_common.tokens import GRANT_NODE as GRANT_NODE
    from eugene_plexus_common.tokens import GRANT_STANDBY as GRANT_STANDBY
    from eugene_plexus_common.tokens import ISSUER_CONTROL as ISSUER_CONTROL
    from eugene_plexus_common.tokens import LEEWAY_SECONDS as LEEWAY_SECONDS
    from eugene_plexus_common.tokens import LOCAL_SERVICE_TTL_SECONDS as LOCAL_SERVICE_TTL_SECONDS
    from eugene_plexus_common.tokens import MAX_CLIENT_SECONDS as MAX_CLIENT_SECONDS
    from eugene_plexus_common.tokens import MAX_EXCHANGED_SECONDS as MAX_EXCHANGED_SECONDS
    from eugene_plexus_common.tokens import MAX_LOCAL_SERVICE_SECONDS as MAX_LOCAL_SERVICE_SECONDS
    from eugene_plexus_common.tokens import MAX_REMOTE_SERVICE_SECONDS as MAX_REMOTE_SERVICE_SECONDS
    from eugene_plexus_common.tokens import MAX_SESSION_SECONDS as MAX_SESSION_SECONDS
    from eugene_plexus_common.tokens import OPERATIONS_TTL_SECONDS as OPERATIONS_TTL_SECONDS
    from eugene_plexus_common.tokens import POWER_OPERATE_MACHINES as POWER_OPERATE_MACHINES
    from eugene_plexus_common.tokens import POWER_OPERATE_MODELS as POWER_OPERATE_MODELS
    from eugene_plexus_common.tokens import POWERS as POWERS
    from eugene_plexus_common.tokens import RECIPIENT_CONTROL as RECIPIENT_CONTROL
    from eugene_plexus_common.tokens import RECIPIENT_GATEWAY as RECIPIENT_GATEWAY
    from eugene_plexus_common.tokens import REMOTE_SERVICE_TTL_SECONDS as REMOTE_SERVICE_TTL_SECONDS
    from eugene_plexus_common.tokens import SESSION_TTL_SECONDS as SESSION_TTL_SECONDS
    from eugene_plexus_common.tokens import SKEW_WARN_AFTER_SECONDS as SKEW_WARN_AFTER_SECONDS
    from eugene_plexus_common.tokens import SKEW_WARN_INTERVAL_SECONDS as SKEW_WARN_INTERVAL_SECONDS
    from eugene_plexus_common.tokens import STANDALONE_NODE as STANDALONE_NODE
    from eugene_plexus_common.tokens import SUB_AGENT as SUB_AGENT
    from eugene_plexus_common.tokens import SUB_CONTROL as SUB_CONTROL
    from eugene_plexus_common.tokens import SUB_GATEWAY as SUB_GATEWAY
    from eugene_plexus_common.tokens import SUB_OPERATOR as SUB_OPERATOR
    from eugene_plexus_common.tokens import SUB_STANDBY as SUB_STANDBY
    from eugene_plexus_common.tokens import TYP_ADMINISTRATION as TYP_ADMINISTRATION
    from eugene_plexus_common.tokens import TYP_BUNDLE as TYP_BUNDLE
    from eugene_plexus_common.tokens import TYP_CLIENT as TYP_CLIENT
    from eugene_plexus_common.tokens import TYP_OPERATIONS as TYP_OPERATIONS
    from eugene_plexus_common.tokens import TYP_SERVICE as TYP_SERVICE
    from eugene_plexus_common.tokens import TYP_SESSION as TYP_SESSION
    from eugene_plexus_common.tokens import Any as Any
    from eugene_plexus_common.tokens import BundleError as BundleError
    from eugene_plexus_common.tokens import BundleFile as BundleFile
    from eugene_plexus_common.tokens import Claims as Claims
    from eugene_plexus_common.tokens import Collection as Collection
    from eugene_plexus_common.tokens import Ed25519PrivateKey as Ed25519PrivateKey
    from eugene_plexus_common.tokens import Ed25519PublicKey as Ed25519PublicKey
    from eugene_plexus_common.tokens import Mapping as Mapping
    from eugene_plexus_common.tokens import Path as Path
    from eugene_plexus_common.tokens import Signer as Signer
    from eugene_plexus_common.tokens import TokenError as TokenError
    from eugene_plexus_common.tokens import TrustBundle as TrustBundle
    from eugene_plexus_common.tokens import TrustKey as TrustKey
    from eugene_plexus_common.tokens import _aud as _aud
    from eugene_plexus_common.tokens import _b64url as _b64url
    from eugene_plexus_common.tokens import _check_epoch as _check_epoch
    from eugene_plexus_common.tokens import _check_grants as _check_grants
    from eugene_plexus_common.tokens import _check_lifetime as _check_lifetime
    from eugene_plexus_common.tokens import _last_skew_warning as _last_skew_warning
    from eugene_plexus_common.tokens import _operations_claims as _operations_claims
    from eugene_plexus_common.tokens import _require_str as _require_str
    from eugene_plexus_common.tokens import accepts_replacement as accepts_replacement
    from eugene_plexus_common.tokens import annotations as annotations
    from eugene_plexus_common.tokens import build_bundle as build_bundle
    from eugene_plexus_common.tokens import dataclass as dataclass
    from eugene_plexus_common.tokens import field as field
    from eugene_plexus_common.tokens import generate_private_key as generate_private_key
    from eugene_plexus_common.tokens import load_private as load_private
    from eugene_plexus_common.tokens import load_public as load_public
    from eugene_plexus_common.tokens import log as log
    from eugene_plexus_common.tokens import no_longer_followed as no_longer_followed
    from eugene_plexus_common.tokens import node_of as node_of
    from eugene_plexus_common.tokens import node_recipient as node_recipient
    from eugene_plexus_common.tokens import note_clock_skew as note_clock_skew
    from eugene_plexus_common.tokens import operations_revocation as operations_revocation
    from eugene_plexus_common.tokens import parse_bundle as parse_bundle
    from eugene_plexus_common.tokens import private_to_b64 as private_to_b64
    from eugene_plexus_common.tokens import public_b64 as public_b64
    from eugene_plexus_common.tokens import public_raw as public_raw
    from eugene_plexus_common.tokens import serialization as serialization
    from eugene_plexus_common.tokens import thumbprint as thumbprint
    from eugene_plexus_common.tokens import verify as verify
    from eugene_plexus_common.tokens import write_bundle_file as write_bundle_file
else:
    sys.modules[__name__] = _canonical
