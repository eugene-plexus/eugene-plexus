"""`GET /v1/catalogue/starter`, and a pasted URL on the search endpoint.

The starter endpoint ranks a recorded hub (`starter_hub`, the listing of
2026-12-12) and must still answer with the hub **unreachable**: the
screen where a person picks their first model should not be the screen
that fails with a traceback.
"""

from __future__ import annotations

from collections.abc import Iterator

import httpx
import pytest
from fastapi.testclient import TestClient

from eugene_plexus_library import hardware
from eugene_plexus_library._generated.models import Arch, Gpu, HostHardware, Os, Vendor
from eugene_plexus_library.config import ConfigStore

from .conftest import mock_hubs
from .starter_hub import FakeHub

GIB = 1024**3

# A fixed machine, for `test_catalogue_routes`'s reason: `_budget` calls
# `hardware.detect()` per request, so an unpinned host makes the
# recommendation depend on what else is holding the GPU right now.
HOST = HostHardware(
    hostname="fixture",
    os=Os.linux,
    arch=Arch.x64,
    cpuCount=16,
    ramTotalBytes=96 * GIB,
    ramAvailableBytes=64 * GIB,
    unifiedMemory=False,
    gpus=[
        Gpu(
            index=0,
            name="Fixture GPU",
            vendor=Vendor.nvidia,
            vramTotalBytes=32 * GIB,
            vramFreeBytes=32 * GIB,
        )
    ],
)

REPO_INFO = {
    "author": "unsloth",
    "sha": "commit1",
    "downloads": 4242,
    "likes": 7,
    "gated": False,
    "tags": ["gguf", "license:apache-2.0"],
    "gguf": {"total": 8_000_000_000, "architecture": "qwen35", "context_length": 262144},
}

SEARCH = [{"id": "org/from-search", "author": "org", "downloads": 1, "tags": ["gguf"]}]


HUB = FakeHub()


def upstream(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path == "/api/models":
        # The starter's ranking asks for each card's data; a search does not.
        if "cardData" in request.url.params.get_list("expand[]"):
            return HUB.handle(request)
        return httpx.Response(200, json=SEARCH)
    if "/tree/" in path or "/resolve/" in path:
        return HUB.handle(request)
    if path == "/api/models/unsloth/Qwen3.8-27B-GGUF":
        return httpx.Response(200, json=REPO_INFO)
    # **How the hub actually answers for a repo that does not exist.**
    # Measured against the live hub: 401 `Invalid username or password`,
    # not 404 -- to an unauthenticated caller "gone" and "private" are
    # deliberately the same answer. A fixture returning 404 here would
    # have passed against code that only handled 404, which is exactly
    # what the first acceptance run caught.
    return httpx.Response(401, json={"error": "Invalid username or password."})


@pytest.fixture
def catalogue_client(
    configured_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    HUB.calls.clear()
    HUB.down = False
    inner = httpx.AsyncClient(transport=httpx.MockTransport(upstream), follow_redirects=False)
    mock_hubs(configured_client.app, inner)
    monkeypatch.setattr(hardware, "detect", lambda: HOST)
    yield configured_client


@pytest.fixture
def offline_client(
    configured_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    """A client whose hub refuses every connection."""

    def dead(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route to host", request=request)

    inner = httpx.AsyncClient(transport=httpx.MockTransport(dead), follow_redirects=False)
    mock_hubs(configured_client.app, inner)
    monkeypatch.setattr(hardware, "detect", lambda: HOST)
    yield configured_client


# --- the starter set ---------------------------------------------------


def test_the_starter_set_is_the_hubs_ranking_with_a_recommendation(
    catalogue_client: TestClient,
) -> None:
    body = catalogue_client.get("/v1/catalogue/starter").json()
    assert body["source"] == "hub"
    assert body["hub"] == "Hugging Face" and body["hubReachable"] is True
    assert body["rankedAt"]
    assert [m["baseModel"] for m in body["models"]] == [
        "Qwen/Qwen3.5-4B",
        "Qwen/Qwen3.5-9B",
        "google/gemma-4-12B-it",
        "Qwen/Qwen3.8-27B",
        "Qwen/Qwen3.6-35B-A3B",
    ]
    assert body["recommended"]["reason"]
    for model in body["models"]:
        assert model["fit"]["verdict"] in {"fits", "tight", "split", "no"}
        assert model["openLicense"] is True
        assert model["why"].startswith("Most downloaded ")


def test_the_starter_set_takes_the_callers_architectures(catalogue_client: TestClient) -> None:
    body = catalogue_client.get(
        "/v1/catalogue/starter", params={"architectures": "gemma4,llama"}
    ).json()
    assert [m["baseModel"] for m in body["models"]] == ["google/gemma-4-12B-it"]


def test_the_cpu_file_size_is_configurable_and_applies_immediately(catalogue_client):
    client = catalogue_client
    key = "starterCpuMaxFileGiB"
    fields = {f["key"]: f for f in client.get("/v1/config/schema").json()["fields"]}
    assert fields[key]["default"] == 5
    assert fields[key]["minimum"] == 1 and fields[key]["maximum"] == 64
    assert "starterCpuFloorTokensPerSecond" not in fields
    assert client.get("/v1/config").json()[key] == 5
    url = "/v1/catalogue/starter?vramBytes=0&ramBytes=68719476736"
    first = client.get(url).json()
    # With 64 GB of RAM the 2.7B-active MoE wins over the dense 4B.
    assert first["recommended"]["sizeClass"] == "30B MoE"
    assert "size rule" in first["recommended"]["reason"]
    small = client.get("/v1/catalogue/starter?vramBytes=0&ramBytes=17179869184").json()
    assert small["recommended"]["sizeClass"] == "4B"
    changed = client.patch("/v1/config", json={key: 8}).json()
    assert changed["applied"] == [key] and not changed["rejected"]
    larger = client.get("/v1/catalogue/starter?vramBytes=0&ramBytes=17179869184").json()
    assert larger["recommended"]["sizeClass"] == "14B"
    for invalid in (0, 65, True):
        assert client.patch("/v1/config", json={key: invalid}).json()["rejected"]
    client.patch("/v1/config", json={key: None})
    assert client.get("/v1/config").json()[key] == 5


@pytest.mark.parametrize("value", ["broken", -1, 65, True, float("nan"), float("inf")])
def test_invalid_saved_cpu_file_size_uses_and_reports_default(tmp_path, value):
    import yaml

    key = "starterCpuMaxFileGiB"
    path = tmp_path / "config.yaml"
    path.write_text(yaml.safe_dump({key: value}))
    store = ConfigStore(path)
    store.load()
    assert store.as_document().model_dump()[key] == 5
    assert store.starter_cpu_max_file_gib() == 5


def test_an_old_cpu_floor_in_the_config_file_is_ignored(tmp_path) -> None:
    path = tmp_path / "config.yaml"
    path.write_text("starterCpuFloorTokensPerSecond: 14\n", encoding="utf-8")
    store = ConfigStore(path)
    store.load()
    assert "starterCpuFloorTokensPerSecond" not in store.as_document().model_dump()


def test_it_answers_with_the_hub_unreachable(offline_client: TestClient) -> None:
    """No ranking was ever kept and the hub refuses: an empty answer that
    names the cause, and the search beside it says the hub is unreachable."""
    response = offline_client.get("/v1/catalogue/starter")
    assert response.status_code == 200
    body = response.json()
    assert body["models"] == [] and body["hubReachable"] is False
    assert any("Could not reach" in note for note in body["notes"])
    searched = offline_client.post("/v1/catalogue/search", json={"q": "x"})
    assert searched.status_code == 200
    body = searched.json()
    assert body["results"] == []
    hub = next(s for s in body["sources"] if s["kind"] == "hf_hub")
    assert hub["problem"], "an unreachable hub is named, not an empty search"


def test_the_context_is_the_one_the_caller_asked_for(catalogue_client: TestClient) -> None:
    body = catalogue_client.get("/v1/catalogue/starter", params={"contextLength": 32768}).json()
    assert all(m["fit"]["contextLength"] == 32768 for m in body["models"])
    assert "32,768" in body["recommended"]["reason"]


def test_a_vram_override_scores_against_another_machine(
    catalogue_client: TestClient,
) -> None:
    """The multi-host case: the machine a launch runs on is not the one
    the library runs on, and the recommendation must be about the
    former."""
    big = catalogue_client.get(
        "/v1/catalogue/starter", params={"vramBytes": 80 * GIB, "contextLength": 16384}
    ).json()
    small = catalogue_client.get(
        "/v1/catalogue/starter", params={"vramBytes": 6 * GIB, "contextLength": 16384}
    ).json()
    assert big["recommended"]["sizeClass"] != small["recommended"]["sizeClass"]


def test_an_operators_own_list_replaces_the_hubs(catalogue_client: TestClient, tmp_path) -> None:
    """`starterModelsFile`, and the `configured` source that says the
    operator did it. The hub is not asked. An empty list is a valid answer
    meaning "no recommendation" rather than a bug."""
    path = tmp_path / "mine.yaml"
    path.write_text("reviewed: 2026-09-16\nclasses: []\n", encoding="utf-8")
    response = catalogue_client.patch("/v1/config", json={"starterModelsFile": str(path)})
    assert response.status_code == 200, response.text
    body = catalogue_client.get("/v1/catalogue/starter").json()
    assert body["source"] == "configured"
    assert body["models"] == []
    assert body.get("recommended") is None
    assert body.get("rankedAt") is None and body.get("hub") is None
    assert HUB.calls == []


def test_a_pasted_url_resolves_to_one_repo(catalogue_client: TestClient) -> None:
    body = catalogue_client.post(
        "/v1/catalogue/search",
        json={"q": "https://huggingface.co/unsloth/Qwen3.8-27B-GGUF/tree/main"},
    ).json()
    assert body["interpretedAs"] == "repo"
    assert body["interpretedFrom"] == "unsloth/Qwen3.8-27B-GGUF"
    assert [r["repo"] for r in body["results"]] == ["unsloth/Qwen3.8-27B-GGUF"]
    assert body["results"][0]["downloads"] == 4242


def test_a_bare_owner_slash_name_resolves_too(catalogue_client: TestClient) -> None:
    body = catalogue_client.post(
        "/v1/catalogue/search", json={"q": "unsloth/Qwen3.8-27B-GGUF"}
    ).json()
    assert body["interpretedAs"] == "repo"


def test_a_url_that_does_not_resolve_is_a_404_naming_the_repo(
    catalogue_client: TestClient,
) -> None:
    """A URL names one repo and nothing else, so an empty result list
    would be the silent failure -- the exact shape of the dead end this
    replaces.

    The upstream status is 401 and the answer here is 404, deliberately:
    the person pasted a link, and "this install cannot see that repo" is
    the true statement. The detail says all three reasons because
    upstream refuses to distinguish them.
    """
    response = catalogue_client.post(
        "/v1/catalogue/search", json={"q": "https://huggingface.co/nobody/nothing"}
    )
    assert response.status_code == 404
    detail = response.json()["detail"]["detail"]
    assert "nobody/nothing" in detail
    assert "private" in detail and "Where to find models" in detail


def test_a_bare_name_that_does_not_resolve_falls_through_to_a_search(
    catalogue_client: TestClient,
) -> None:
    """It may simply be what they meant to type. A guess that misses is
    a search, not an error."""
    body = catalogue_client.post("/v1/catalogue/search", json={"q": "nobody/nothing"}).json()
    assert body["interpretedAs"] == "search"
    assert [r["repo"] for r in body["results"]] == ["org/from-search"]


def test_an_ordinary_query_is_still_an_ordinary_search(
    catalogue_client: TestClient,
) -> None:
    body = catalogue_client.post("/v1/catalogue/search", json={"q": "qwen"}).json()
    assert body["interpretedAs"] == "search"
    assert [r["repo"] for r in body["results"]] == ["org/from-search"]


def test_a_shared_memory_gpu_on_another_host_is_scored_as_one_pool(
    catalogue_client: TestClient,
) -> None:
    """`unifiedMemory` reaches the starter set, which is where an
    integrated-GPU owner is first told what fits (2026-09-27)."""
    body = catalogue_client.get(
        "/v1/catalogue/starter",
        params={"vramBytes": 14 * GIB, "ramBytes": 26 * GIB, "unifiedMemory": "true"},
    ).json()
    assert body["models"], body
    assert all(m["fit"]["budget"]["unifiedMemory"] is True for m in body["models"])


def test_the_starter_route_takes_the_card_count(catalogue_client: TestClient) -> None:
    body = catalogue_client.get(
        "/v1/catalogue/starter",
        params={"vramBytes": 60 * GIB, "ramBytes": 64 * GIB, "gpuCount": 2},
    ).json()
    assert body["models"], body
    assert all(m["fit"]["budget"]["gpuCount"] == 2 for m in body["models"])
