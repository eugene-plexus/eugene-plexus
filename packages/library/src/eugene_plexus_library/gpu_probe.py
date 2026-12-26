"""Canonical shared module alias (`eugene_plexus_common.gpu_probe`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.gpu_probe as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.gpu_probe import _APU_CARVE_OUT_CEILING as _APU_CARVE_OUT_CEILING
    from eugene_plexus_common.gpu_probe import _ATTRIBUTE_CORE_COMPUTE as _ATTRIBUTE_CORE_COMPUTE
    from eugene_plexus_common.gpu_probe import (
        _DEDICATED_ADAPTER_MEMORY as _DEDICATED_ADAPTER_MEMORY,
    )
    from eugene_plexus_common.gpu_probe import _DISPLAY_CLASS as _DISPLAY_CLASS
    from eugene_plexus_common.gpu_probe import _DRIVER_DESCRIPTION as _DRIVER_DESCRIPTION
    from eugene_plexus_common.gpu_probe import _GUID as _GUID
    from eugene_plexus_common.gpu_probe import _HARDWARE_ID as _HARDWARE_ID
    from eugene_plexus_common.gpu_probe import _IID_ADAPTER as _IID_ADAPTER
    from eugene_plexus_common.gpu_probe import _IID_ADAPTER_FACTORY as _IID_ADAPTER_FACTORY
    from eugene_plexus_common.gpu_probe import _IID_ADAPTER_LIST as _IID_ADAPTER_LIST
    from eugene_plexus_common.gpu_probe import _INSTANCE_LUID as _INSTANCE_LUID
    from eugene_plexus_common.gpu_probe import _INTEL_INTEGRATED_SLOT as _INTEL_INTEGRATED_SLOT
    from eugene_plexus_common.gpu_probe import _IS_HARDWARE as _IS_HARDWARE
    from eugene_plexus_common.gpu_probe import _IS_INTEGRATED as _IS_INTEGRATED
    from eugene_plexus_common.gpu_probe import _PDH_FMT_LARGE as _PDH_FMT_LARGE
    from eugene_plexus_common.gpu_probe import _SHARED_SYSTEM_MEMORY as _SHARED_SYSTEM_MEMORY
    from eugene_plexus_common.gpu_probe import _VENDOR_IDS as _VENDOR_IDS
    from eugene_plexus_common.gpu_probe import _VENDOR_NAMES as _VENDOR_NAMES
    from eugene_plexus_common.gpu_probe import AMD as AMD
    from eugene_plexus_common.gpu_probe import INTEL as INTEL
    from eugene_plexus_common.gpu_probe import NVIDIA as NVIDIA
    from eugene_plexus_common.gpu_probe import OTHER as OTHER
    from eugene_plexus_common.gpu_probe import QUALCOMM as QUALCOMM
    from eugene_plexus_common.gpu_probe import Adapter as Adapter
    from eugene_plexus_common.gpu_probe import Any as Any
    from eugene_plexus_common.gpu_probe import Callable as Callable
    from eugene_plexus_common.gpu_probe import Family as Family
    from eugene_plexus_common.gpu_probe import GpuProbeError as GpuProbeError
    from eugene_plexus_common.gpu_probe import MetalDevice as MetalDevice
    from eugene_plexus_common.gpu_probe import Path as Path
    from eugene_plexus_common.gpu_probe import Sequence as Sequence
    from eugene_plexus_common.gpu_probe import _describe as _describe
    from eugene_plexus_common.gpu_probe import _hex as _hex
    from eugene_plexus_common.gpu_probe import _int as _int
    from eugene_plexus_common.gpu_probe import _method as _method
    from eugene_plexus_common.gpu_probe import _os_name as _os_name
    from eugene_plexus_common.gpu_probe import _PdhCounterItem as _PdhCounterItem
    from eugene_plexus_common.gpu_probe import _PdhCounterValue as _PdhCounterValue
    from eugene_plexus_common.gpu_probe import _read as _read
    from eugene_plexus_common.gpu_probe import _release as _release
    from eugene_plexus_common.gpu_probe import _slot as _slot
    from eugene_plexus_common.gpu_probe import _windows_usage as _windows_usage
    from eugene_plexus_common.gpu_probe import _wired_limit_mb as _wired_limit_mb
    from eugene_plexus_common.gpu_probe import adapters as adapters
    from eugene_plexus_common.gpu_probe import annotations as annotations
    from eugene_plexus_common.gpu_probe import beside_nvidia as beside_nvidia
    from eugene_plexus_common.gpu_probe import combinable_with_cuda as combinable_with_cuda
    from eugene_plexus_common.gpu_probe import dataclass as dataclass
    from eugene_plexus_common.gpu_probe import family as family
    from eugene_plexus_common.gpu_probe import field as field
    from eugene_plexus_common.gpu_probe import linux_adapters as linux_adapters
    from eugene_plexus_common.gpu_probe import log as log
    from eugene_plexus_common.gpu_probe import metal_device as metal_device
    from eugene_plexus_common.gpu_probe import vulkan_build_published as vulkan_build_published
    from eugene_plexus_common.gpu_probe import vulkan_loader_present as vulkan_loader_present
    from eugene_plexus_common.gpu_probe import vulkan_selection as vulkan_selection
    from eugene_plexus_common.gpu_probe import windows_adapters as windows_adapters
    from eugene_plexus_common.gpu_probe import working_set_bytes as working_set_bytes
else:
    sys.modules[__name__] = _canonical
