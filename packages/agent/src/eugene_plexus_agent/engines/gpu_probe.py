"""Canonical shared module alias (`eugene_plexus_common.gpu_probe`)."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import eugene_plexus_common.gpu_probe as _canonical

if TYPE_CHECKING:
    from eugene_plexus_common.gpu_probe import (
        AMD as AMD,
        Adapter as Adapter,
        Any as Any,
        Callable as Callable,
        Family as Family,
        GpuProbeError as GpuProbeError,
        INTEL as INTEL,
        MetalDevice as MetalDevice,
        NVIDIA as NVIDIA,
        OTHER as OTHER,
        Path as Path,
        QUALCOMM as QUALCOMM,
        Sequence as Sequence,
        _APU_CARVE_OUT_CEILING as _APU_CARVE_OUT_CEILING,
        _ATTRIBUTE_CORE_COMPUTE as _ATTRIBUTE_CORE_COMPUTE,
        _DEDICATED_ADAPTER_MEMORY as _DEDICATED_ADAPTER_MEMORY,
        _DISPLAY_CLASS as _DISPLAY_CLASS,
        _DRIVER_DESCRIPTION as _DRIVER_DESCRIPTION,
        _GUID as _GUID,
        _HARDWARE_ID as _HARDWARE_ID,
        _IID_ADAPTER as _IID_ADAPTER,
        _IID_ADAPTER_FACTORY as _IID_ADAPTER_FACTORY,
        _IID_ADAPTER_LIST as _IID_ADAPTER_LIST,
        _INSTANCE_LUID as _INSTANCE_LUID,
        _INTEL_INTEGRATED_SLOT as _INTEL_INTEGRATED_SLOT,
        _IS_HARDWARE as _IS_HARDWARE,
        _IS_INTEGRATED as _IS_INTEGRATED,
        _PDH_FMT_LARGE as _PDH_FMT_LARGE,
        _PdhCounterItem as _PdhCounterItem,
        _PdhCounterValue as _PdhCounterValue,
        _SHARED_SYSTEM_MEMORY as _SHARED_SYSTEM_MEMORY,
        _VENDOR_IDS as _VENDOR_IDS,
        _VENDOR_NAMES as _VENDOR_NAMES,
        _describe as _describe,
        _hex as _hex,
        _int as _int,
        _method as _method,
        _os_name as _os_name,
        _read as _read,
        _release as _release,
        _slot as _slot,
        _windows_usage as _windows_usage,
        _wired_limit_mb as _wired_limit_mb,
        adapters as adapters,
        annotations as annotations,
        beside_nvidia as beside_nvidia,
        combinable_with_cuda as combinable_with_cuda,
        dataclass as dataclass,
        family as family,
        field as field,
        linux_adapters as linux_adapters,
        log as log,
        metal_device as metal_device,
        vulkan_build_published as vulkan_build_published,
        vulkan_loader_present as vulkan_loader_present,
        vulkan_selection as vulkan_selection,
        windows_adapters as windows_adapters,
        working_set_bytes as working_set_bytes,
    )
else:
    sys.modules[__name__] = _canonical
