"""library#28: the image fit counts a profile's LoRA stack.

Measured on an RTX 5090, stable-diffusion.cpp master-1206-baf0da0 (call
LORA-APPLY): at runtime a stack costs about its files; merged it costs the
model's weights again, per stack and per weight.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from eugene_plexus_library import fit as fit_mod
from eugene_plexus_library._generated.models import (
    FitModelKind,
    ImageLoraApplyMode,
    MemoryBudget,
    Source,
)

from .conftest import qwen_like_kv, write_gguf

GIB = 2**30
MIB = 2**20
WEIGHTS = 2_132_696_762  # SD 1.5 fp16
LORAS = 134_621_556  # the 135 MB LCM LoRA


def _budget() -> MemoryBudget:
    return MemoryBudget(
        vramFreeBytes=30 * GIB,
        vramTotalBytes=32 * GIB,
        largestGpuFreeBytes=30 * GIB,
        ramAvailableBytes=64 * GIB,
        ramTotalBytes=64 * GIB,
        gpuCount=1,
        unifiedMemory=False,
        source=Source.override,
    )


def _required(**kwargs) -> int:
    return fit_mod.compute_image(
        weights_bytes=WEIGHTS, budget=_budget(), width=512, height=512, **kwargs
    ).requiredBytes


BASE = WEIGHTS + 512 * 512 * 4096 + GIB


def test_no_stack_changes_nothing() -> None:
    assert _required() == BASE
    assert _required(lora_bytes=0, lora_apply=ImageLoraApplyMode.immediately) == BASE


@pytest.mark.parametrize("mode", [None, ImageLoraApplyMode.at_runtime])
def test_at_runtime_and_unset_count_the_files(mode: ImageLoraApplyMode | None) -> None:
    assert _required(lora_bytes=LORAS, lora_apply=mode) == BASE + LORAS


def test_immediately_counts_the_weights_again_and_the_files() -> None:
    assert _required(lora_bytes=LORAS, lora_apply=ImageLoraApplyMode.immediately) == (
        BASE + WEIGHTS + LORAS
    )


def test_auto_merges_safetensors_and_applies_gguf_at_runtime() -> None:
    auto = ImageLoraApplyMode.auto
    assert _required(lora_bytes=LORAS, lora_apply=auto) == BASE + WEIGHTS + LORAS
    assert _required(lora_bytes=LORAS, lora_apply=auto, weights_gguf=True) == BASE + LORAS


def test_the_notes_name_the_term_in_each_mode() -> None:
    def notes(mode: ImageLoraApplyMode | None) -> str:
        result = fit_mod.compute_image(
            weights_bytes=WEIGHTS, budget=_budget(), lora_bytes=LORAS, lora_apply=mode
        )
        assert result.model is FitModelKind.image
        return " ".join(result.notes or [])

    runtime = notes(None)
    assert "LoRA" in runtime and "at runtime" in runtime
    assert "merge" not in runtime
    merged = notes(ImageLoraApplyMode.immediately)
    assert "merged" in merged and "another copy" in merged
    assert "slower, not a failure" in merged


def test_a_missing_stack_adds_no_lora_note() -> None:
    result = fit_mod.compute_image(weights_bytes=WEIGHTS, budget=_budget())
    assert not any("LoRA" in note for note in result.notes or [])


def test_the_route_takes_the_stack_and_the_mode(configured_client: TestClient, models_dir) -> None:
    write_gguf(models_dir / "m.gguf", qwen_like_kv(vocab=64))
    configured_client.post("/v1/scan")
    for _ in range(200):
        if configured_client.get("/v1/scan").json()["state"] != "scanning":
            break
    model = configured_client.get("/v1/models").json()["models"][0]

    def ask(**extra) -> dict:
        params = {
            "fitModel": "image",
            "width": 512,
            "height": 512,
            "vramBytes": 24 * GIB,
            "ramBytes": 64 * GIB,
            **extra,
        }
        return configured_client.get(f"/v1/models/{model['id']}/fit", params=params).json()["fit"]

    plain = ask()["requiredBytes"]
    assert ask(loraBytes=LORAS)["requiredBytes"] == plain + LORAS
    assert ask(loraBytes=LORAS, loraApplyMode="at_runtime")["requiredBytes"] == plain + LORAS
    weights = model["sizeBytes"]
    assert (
        ask(loraBytes=LORAS, loraApplyMode="immediately")["requiredBytes"]
        == plain + weights + LORAS
    )
    # A GGUF's `auto` is applied at runtime.
    assert ask(loraBytes=LORAS, loraApplyMode="auto")["requiredBytes"] == plain + LORAS
