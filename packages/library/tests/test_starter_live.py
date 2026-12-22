"""The starter ranking kept for a day, and served when the hub is down (S80-C2).

A recorded hub (`starter_hub`) and a clock the test moves. No network.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

import httpx
import pytest

from eugene_plexus_library import starter_live as live_mod
from eugene_plexus_library._generated.models import StarterSetSource
from eugene_plexus_library.hub import HubClient

from .starter_hub import FakeHub

DAY = 24 * 60 * 60
START = 1_797_000_000.0  # 2026-12-12, near the recording


class Clock:
    def __init__(self) -> None:
        self.now = START

    def __call__(self) -> float:
        return self.now


def hub_of(fake: FakeHub, *, address: str = "https://hub.test", label: str = "Hugging Face"):
    client = HubClient(client=httpx.AsyncClient(transport=fake.transport()))
    client.configure(base_url=address, token=None, enabled=True)
    return live_mod.Hub(address=address, label=label, client=client)


def classes(answer: Any) -> dict[str, str]:
    return {e.size_class: e.base_model for e in answer.entries}


async def settle(live: live_mod.StarterLive) -> None:
    """Wait for any background refresh the answer started."""
    if live._refresh is not None:
        await asyncio.gather(live._refresh, return_exceptions=True)


@pytest.fixture
def clock() -> Clock:
    return Clock()


def test_the_first_request_ranks_and_the_answer_is_kept_on_disk(
    tmp_path: Path, clock: Clock
) -> None:
    fake = FakeHub()
    path = tmp_path / "library-state.starter.json"

    async def run() -> Any:
        live = live_mod.StarterLive(path, clock=clock)
        return await live.answer(hub_of(fake), architectures=None)

    answer = asyncio.run(run())
    assert answer.source is StarterSetSource.hub
    assert answer.hub == "Hugging Face" and answer.hub_reachable is True
    assert classes(answer) == {
        "4B": "Qwen/Qwen3.5-4B",
        "8B": "Qwen/Qwen3.5-9B",
        "14B": "google/gemma-4-12B-it",
        "30B": "Qwen/Qwen3.8-27B",
        "30B MoE": "Qwen/Qwen3.6-35B-A3B",
    }
    assert answer.ranked_at is not None and answer.ranked_at.timestamp() == START
    kept = json.loads(path.read_text(encoding="utf-8"))
    assert kept["hub"]["address"] == "https://hub.test"
    assert not list(tmp_path.glob(".*.tmp")), "the temp file of the atomic write was left behind"


def test_a_fresh_answer_asks_the_hub_nothing(tmp_path: Path, clock: Clock) -> None:
    fake = FakeHub()
    path = tmp_path / "starter.json"

    async def run() -> Any:
        await live_mod.StarterLive(path, clock=clock).answer(hub_of(fake), architectures=None)
        asked = len(fake.calls)
        # A new process on the same data folder, 23 hours later.
        clock.now += DAY - 3600
        again = live_mod.StarterLive(path, clock=clock)
        answer = await again.answer(hub_of(fake), architectures=None)
        await settle(again)
        return asked, answer

    asked, answer = asyncio.run(run())
    assert len(fake.calls) == asked
    assert len(answer.entries) == 5


def test_a_stale_answer_is_served_while_the_hub_is_asked_again(
    tmp_path: Path, clock: Clock
) -> None:
    fake = FakeHub()
    live = live_mod.StarterLive(tmp_path / "starter.json", clock=clock)

    async def run() -> tuple[Any, Any]:
        first = await live.answer(hub_of(fake), architectures=None)
        clock.now += DAY + 1
        stale = await live.answer(hub_of(fake), architectures=None)
        await settle(live)
        return first, stale

    first, stale = asyncio.run(run())
    assert stale.ranked_at == first.ranked_at
    assert fake.listings == 2
    assert live._ranking is not None and live._ranking.ranked_at.timestamp() == START + DAY + 1
    # The second ranking found the same files and read no header again.
    assert fake.header_reads == 5


def test_with_the_hub_down_the_last_answer_is_served_with_its_date(
    tmp_path: Path, clock: Clock
) -> None:
    fake = FakeHub()
    live = live_mod.StarterLive(tmp_path / "starter.json", clock=clock)

    async def run() -> Any:
        await live.answer(hub_of(fake), architectures=None)
        fake.down = True
        clock.now += DAY + 1
        await live.answer(hub_of(fake), architectures=None)  # starts the refresh
        await settle(live)
        return await live.answer(hub_of(fake), architectures=None)

    answer = asyncio.run(run())
    assert answer.hub_reachable is False
    assert answer.ranked_at is not None and answer.ranked_at.timestamp() == START
    assert len(answer.entries) == 5
    assert any("Could not reach https://hub.test" in note for note in answer.notes)


def test_with_no_answer_kept_and_no_hub_the_answer_is_empty_and_says_why(
    tmp_path: Path, clock: Clock
) -> None:
    fake = FakeHub()
    fake.down = True
    answer = asyncio.run(
        live_mod.StarterLive(tmp_path / "starter.json", clock=clock).answer(
            hub_of(fake), architectures=None
        )
    )
    assert answer.entries == []
    assert answer.hub_reachable is False
    assert answer.ranked_at is None
    assert any("Could not reach" in note for note in answer.notes)


def test_a_failed_attempt_is_not_repeated_within_the_minute(tmp_path: Path, clock: Clock) -> None:
    fake = FakeHub()
    fake.down = True
    live = live_mod.StarterLive(tmp_path / "starter.json", clock=clock)

    async def run() -> None:
        await live.answer(hub_of(fake), architectures=None)
        clock.now += 30
        await live.answer(hub_of(fake), architectures=None)

    asyncio.run(run())
    assert fake.calls == ["refused /api/models"]
    assert live._failure is not None and live._failure[0] == START


def test_the_engines_architectures_choose_the_pick(tmp_path: Path, clock: Clock) -> None:
    """A class whose leader this build cannot load takes the next one; a
    class with none it can load is absent."""
    fake = FakeHub()
    live = live_mod.StarterLive(tmp_path / "starter.json", clock=clock)
    # The 30B class's second candidate, Inkling-2-Mini, needs its own files.
    fake.data["trees"]["unsloth/Inkling-2-Mini-GGUF"] = [
        {"path": "Inkling-2-Mini-Q4_K_M.gguf", "size": 15_900_000_000}
    ]
    fake.data["headers"]["unsloth/Inkling-2-Mini-GGUF/Inkling-2-Mini-Q4_K_M.gguf"] = {
        "kv": {
            "general.architecture": "inkling2_loop",
            "inkling2_loop.block_count": 64,
            "inkling2_loop.context_length": 131072,
            "inkling2_loop.embedding_length": 5120,
            "inkling2_loop.attention.head_count": 40,
            "inkling2_loop.attention.head_count_kv": 8,
        },
        "tensorBytes": 15_890_000_000,
        "expertBytes": 0,
    }

    answer = asyncio.run(
        live.answer(hub_of(fake), architectures=frozenset({"inkling2_loop", "gemma4"}))
    )
    assert classes(answer) == {
        "14B": "google/gemma-4-12B-it",
        "30B": "thinkingmachines/Inkling-2-Mini",
    }
    assert not any("architecture list" in note for note in answer.notes)


def test_a_request_without_architectures_says_they_were_not_checked(
    tmp_path: Path, clock: Clock
) -> None:
    answer = asyncio.run(
        live_mod.StarterLive(tmp_path / "s.json", clock=clock).answer(
            hub_of(FakeHub()), architectures=None
        )
    )
    assert any("architecture list" in note for note in answer.notes)


def test_another_hubs_ranking_is_never_this_ones(tmp_path: Path, clock: Clock) -> None:
    fake = FakeHub()
    path = tmp_path / "starter.json"

    async def run() -> Any:
        await live_mod.StarterLive(path, clock=clock).answer(hub_of(fake), architectures=None)
        fake.down = True
        other = hub_of(fake, address="https://mirror.test", label="Mirror")
        return await live_mod.StarterLive(path, clock=clock).answer(other, architectures=None)

    answer = asyncio.run(run())
    assert answer.entries == [] and answer.hub == "Mirror"


def test_a_slow_hub_does_not_hold_the_click_path(tmp_path: Path, clock: Clock) -> None:
    """Past the timeout the request answers "still ranking"; the ranking
    finishes in the background and the next request has it."""
    fake = FakeHub()
    gate = asyncio.Event()

    class Slow(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            await gate.wait()
            return fake.handle(request)

    async def run() -> tuple[Any, Any]:
        client = HubClient(client=httpx.AsyncClient(transport=Slow()))
        client.configure(base_url="https://hub.test", token=None, enabled=True)
        hub = live_mod.Hub(address="https://hub.test", label="Hugging Face", client=client)
        live = live_mod.StarterLive(tmp_path / "starter.json", clock=clock)
        first = await live.answer(hub, architectures=None, wait_seconds=0.05)
        gate.set()
        await settle(live)
        return first, await live.answer(hub, architectures=None)

    first, second = asyncio.run(run())
    assert first.entries == []
    assert any("taking longer than 0.05 seconds" in note for note in first.notes)
    assert len(second.entries) == 5


def test_a_broken_cache_file_ranks_again(tmp_path: Path, clock: Clock) -> None:
    path = tmp_path / "starter.json"
    path.write_text("{ not json", encoding="utf-8")
    fake = FakeHub()
    answer = asyncio.run(
        live_mod.StarterLive(path, clock=clock).answer(hub_of(fake), architectures=None)
    )
    assert len(answer.entries) == 5 and fake.listings == 1


def test_the_architectures_parameter_reads_commas_and_repeats() -> None:
    assert live_mod.architectures_param(None) is None
    assert live_mod.architectures_param("") is None
    assert live_mod.architectures_param("qwen35, gemma4") == frozenset({"qwen35", "gemma4"})
    assert live_mod.architectures_param(["a,b", "c"]) == frozenset({"a", "b", "c"})
