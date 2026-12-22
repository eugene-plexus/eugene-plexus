"""The starter ranking, from a recorded hub listing (row 80).

Fixtures only: `starter_hub` serves the listing recorded on 2026-12-12
and synthesised headers of the files the ranking picked. No network.
"""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
import pytest

from eugene_plexus_library import starter_ranking as ranking
from eugene_plexus_library.hub import HubClient, HubError

from .starter_hub import FakeHub, recorded, row


def leaders(entries: list[dict[str, Any]]) -> dict[str, str]:
    return {
        name: rows[0]["baseModel"] for name, rows in ranking.classes_of(entries).items() if rows
    }


def client_for(hub: FakeHub) -> HubClient:
    client = HubClient(client=httpx.AsyncClient(transport=hub.transport()))
    client.configure(base_url="https://hub.test", token=None, enabled=True)
    return client


# --- ranking the recorded listing -----------------------------------------


def test_the_recorded_listing_ranks_one_chat_model_per_class() -> None:
    """The 2026-12-12 listing, ranked. 100 rows fill five classes."""
    assert leaders(recorded()["listing"]) == {
        "4B": "Qwen/Qwen3.5-4B",
        "8B": "Qwen/Qwen3.5-9B",
        "14B": "google/gemma-4-12B-it",
        "30B": "Qwen/Qwen3.8-27B",
        "30B MoE": "Qwen/Qwen3.6-35B-A3B",
    }


def test_a_class_ranks_by_downloads_summed_over_the_repos_naming_the_base() -> None:
    classes = ranking.classes_of(recorded()["listing"])
    top = classes["30B"][0]
    # Twelve repos name Qwen3.8-27B as their base; their downloads are summed.
    assert top["downloads30d"] == 30_871_287
    # One of them read 1.86B off the wrong file; the mode of the twelve wins.
    assert top["parameters"] == 26_895_998_464
    assert [c["baseModel"] for c in classes["30B"]][:2] == [
        "Qwen/Qwen3.8-27B",
        "thinkingmachines/Inkling-2-Mini",
    ]


def test_base_model_aggregation_case_folds_and_counts_a_bundle_as_itself() -> None:
    rows = [
        row("a/x-GGUF", base="vendor/Gemma-E4B-it", total=8_000_000_000, downloads=10),
        row("b/x-GGUF", base="vendor/gemma-e4b-it", total=8_000_000_000, downloads=20),
        row("c/bundle", base=["v/one", "v/two"], total=8_000_000_000, downloads=1_000),
    ]
    candidates, _dropped = ranking.rank(rows)
    family = candidates["vendor/gemma-e4b-it"]
    assert family.downloads == 30
    assert sorted(r for r, _ in family.repos) == ["a/x-GGUF", "b/x-GGUF"]
    # A bundle is its own candidate and never merged into either base.
    assert "c/bundle" in candidates and candidates["c/bundle"].flags
    assert [c.key for c in ranking.by_class(candidates)["8B"]] == ["vendor/gemma-e4b-it"]


def test_a_repo_naming_no_base_model_is_its_own_candidate() -> None:
    """It ranks on its own downloads, and stands in for no other model."""
    eights = ranking.classes_of(recorded()["listing"])["8B"]
    assert [c["baseModel"] for c in eights][:2] == [
        "Qwen/Qwen3.5-9B",
        "ornith-ai/Ornith-1.5-9B-GGUF",
    ]
    assert eights[1]["repos"] == ["ornith-ai/Ornith-1.5-9B-GGUF"]
    assert "ornith-ai/Ornith-1.5-9B-GGUF" not in eights[0]["repos"]


def test_a_repo_without_a_chat_template_is_dropped_and_named() -> None:
    rows = [row("a/base-GGUF", base="v/base", total=8_000_000_000, downloads=9, chat=False)]
    candidates, dropped = ranking.rank(rows)
    assert candidates == {}
    assert dropped[0]["repo"] == "a/base-GGUF" and "chat template" in dropped[0]["why"]


# --- S80-C1: which repo ---------------------------------------------------

BASE = "vendor/Model-8B"


def c1_rows() -> list[dict[str, Any]]:
    return [
        row("mirror/Model-8B-GGUF", base=BASE, total=8_000_000_000, downloads=500),
        row("other/Model-8B-GGUF", base=BASE, total=8_000_000_000, downloads=300),
        # Names the 8B as its base, has the most downloads, and is de-aligned.
        row("x/Model-8B-abliterated-GGUF", base=BASE, total=8_000_000_000, downloads=900),
        # A finetune of the 8B that names its own intermediate as its base.
        row(
            "tuner/Model-8B-Fable-GGUF",
            base="tuner/Model-8B-Fable",
            total=8_000_000_000,
            downloads=1_200,
        ),
    ]


def test_a_finetune_naming_a_different_base_never_stands_in() -> None:
    """S80-C1: the finetune has more downloads than every mirror of the
    base, and it is its own candidate; the base's repos are the ones
    that name it."""
    candidates, _ = ranking.rank(c1_rows())
    base = candidates[BASE.lower()]
    assert "tuner/Model-8B-Fable-GGUF" not in base.repo_order()
    assert base.repo_order() == ["mirror/Model-8B-GGUF", "other/Model-8B-GGUF"]
    # The finetune wins only on its own downloads (1,200 against the base's
    # 1,700 summed over three repos), and here it does not.
    assert [c.key for c in ranking.by_class(candidates)["8B"]][:2] == [
        BASE.lower(),
        "tuner/model-8b-fable",
    ]


def test_a_de_aligned_repo_counts_toward_the_model_and_is_never_handed_out() -> None:
    candidates, _ = ranking.rank(c1_rows())
    base = candidates[BASE.lower()]
    assert base.downloads == 1_700
    assert "x/Model-8B-abliterated-GGUF" not in base.repo_order()


def test_a_finetune_with_more_downloads_than_the_base_wins_as_itself() -> None:
    rows = c1_rows()
    rows[3]["downloads"] = 5_000
    candidates, _ = ranking.rank(rows)
    top = ranking.by_class(candidates)["8B"][0]
    assert top.key == "tuner/model-8b-fable"
    assert top.repo_order() == ["tuner/Model-8B-Fable-GGUF"]


def test_the_most_downloaded_repo_with_the_quant_is_the_pick() -> None:
    hub = FakeHub()
    hub.data["trees"] = {
        # The most downloaded repo has only legacy quants; the next has Q4_K_M.
        "mirror/Model-8B-GGUF": [{"path": "m-Q4_0.gguf", "size": 4_600_000_000}],
        "other/Model-8B-GGUF": [
            {"path": "m-Q4_K_M.gguf", "size": 4_900_000_000},
            {"path": "m-Q8_0.gguf", "size": 8_500_000_000},
        ],
    }
    picked = asyncio.run(
        ranking.pick_repo_and_quant(
            client_for(hub),
            ["mirror/Model-8B-GGUF", "other/Model-8B-GGUF"],
            parameters=8_000_000_000,
        )
    )
    assert picked is not None
    repo, chosen = picked
    assert (repo, chosen.label) == ("other/Model-8B-GGUF", "Q4_K_M")


def test_a_hub_that_answers_no_tree_is_an_error_not_an_unusable_model() -> None:
    hub = FakeHub()
    hub.down = True
    with pytest.raises(HubError):
        asyncio.run(ranking.pick_repo_and_quant(client_for(hub), ["a/b"], parameters=1))


# --- the entry: the file's own header -------------------------------------


def candidate(size_class: str) -> dict[str, Any]:
    return ranking.classes_of(recorded()["listing"])[size_class][0]


def test_an_entry_carries_the_shape_read_from_the_files_header() -> None:
    hub = FakeHub()
    entry, why = asyncio.run(
        ranking.build_entry(client_for(hub), candidate("14B"), size_class="14B", hub="Hugging Face")
    )
    assert why is None and entry is not None
    assert entry["repo"] == "unsloth/gemma-4-12b-it-GGUF"
    assert entry["recommended"]["file"] == "gemma-4-12b-it-Q4_K_M.gguf"
    assert entry["recommended"]["expertBytes"] == 0
    # Gemma's sliding layers: the per-layer runs the fit needs.
    assert entry["shape"]["layerRuns"]
    assert entry["why"] == (
        "Most downloaded 14B chat model on Hugging Face in the last 30 days: 2,144,176 downloads."
    )


def test_a_moe_entry_proves_its_experts_and_counts_its_active_parameters() -> None:
    hub = FakeHub()
    entry, _ = asyncio.run(
        ranking.build_entry(client_for(hub), candidate("30B MoE"), size_class="30B MoE", hub="H")
    )
    assert entry is not None
    assert entry["recommended"]["expertBytes"] == 20_055_064_576
    # Counted in parameters from the KV block, not bytes: a byte ratio read 4.9B.
    assert entry["recommended"]["activeParameters"] == 2_674_848_384


def test_a_moe_class_refuses_a_file_without_expert_tensors() -> None:
    hub = FakeHub()
    key = "unsloth/Qwen3.6-35B-A3B-MTP-GGUF/Qwen3.6-35B-A3B-UD-Q4_K_M.gguf"
    hub.data["headers"][key]["expertBytes"] = 0
    entry, why = asyncio.run(
        ranking.build_entry(client_for(hub), candidate("30B MoE"), size_class="30B MoE", hub="H")
    )
    assert entry is None and why and "no expert tensors" in why


def test_the_same_file_again_is_not_read_again() -> None:
    """A daily refresh costs a tree call per pick; the header is read only
    when the pick's file changed."""
    hub = FakeHub()
    client = client_for(hub)
    first, _ = asyncio.run(ranking.build_entry(client, candidate("4B"), size_class="4B", hub="H"))
    reads = hub.header_reads
    assert reads >= 1
    again, _ = asyncio.run(
        ranking.build_entry(client, candidate("4B"), size_class="4B", hub="H", previous=first)
    )
    assert hub.header_reads == reads
    assert again is not None and first is not None and again["shape"] == first["shape"]


@pytest.mark.parametrize(
    ("kv", "expected"),
    [
        (
            {"expert_count": 128, "expert_used_count": 8, "expert_feed_forward_length": 768},
            3_353_032_704,
        ),
        ({"expert_count": 128, "expert_feed_forward_length": 768}, None),
        ({"expert_count": 8, "expert_used_count": 9, "expert_feed_forward_length": 768}, None),
    ],
)
def test_active_parameters_come_from_the_expert_counts(
    kv: dict[str, int], expected: int | None
) -> None:
    class Meta:
        def arch_key(self, suffix: str) -> Any:
            return {"block_count": 48, "embedding_length": 2048, **kv}.get(suffix)

    assert ranking.active_parameters(Meta(), 30_532_122_624) == expected
