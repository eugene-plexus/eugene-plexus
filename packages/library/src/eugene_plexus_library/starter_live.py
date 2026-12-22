"""The hub's starter ranking, kept on disk for a day (row 80, S80-C2).

`starter_ranking` turns one listing call into ranked candidates per size
class and reads each pick's file. This module decides when that runs and
keeps the answer:

* **The first request ranks**, on its own path, for at most
  `CLICK_PATH_SECONDS`. Past that the request answers "still ranking"
  and the ranking finishes in the background for the next one.
* **The answer is kept for 24 hours** in the Library's data folder
  (`library-state.starter.json`, beside the state file), written to a
  temp file, fsync'd and swapped in with `os.replace`, so a crash leaves
  the old file. After 24 hours the kept answer is served while a refresh
  runs in the background.
* **When the hub cannot be reached**, the kept answer is served with its
  date and `hubReachable: false`, and the cause in `notes`. With none
  kept, the answer is empty with that cause; the client offers search.
  A failed attempt is not repeated for `RETRY_SECONDS`, so Home's poll
  does not hammer a hub that is down.

**Which pick a class shows depends on the caller's engine**: the first
ranked candidate whose architecture the caller's llama.cpp build loads.
So the cache keeps up to five candidates per class and builds an entry
(a tree call and a header read) only for a candidate some caller needed.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import starter as starter_mod
from . import starter_ranking as ranking_mod
from ._generated.models import StarterSetSource
from ._private_files import write_private_text
from .hub import HubClient, HubError

log = logging.getLogger(__name__)

FRESH_SECONDS = 24 * 60 * 60
"""How long a ranking is served without asking the hub again (S80-C2)."""

RETRY_SECONDS = 60
"""How long after a failed attempt the hub is left alone."""

CLICK_PATH_SECONDS = 15.0
"""The most a request waits for the hub. Measured 2026-12-12 on a cold
cache: the listing and five builds took about 3 seconds; 15 leaves room
for a slow link without leaving Home's first card blank for long."""

CACHE_VERSION = 1


@dataclass
class Ranking:
    """One ranking of one hub: candidates per class and the entries built."""

    hub_address: str
    hub_label: str
    ranked_at: datetime
    classes: dict[str, list[dict[str, Any]]]
    #: Candidate key -> an entry in the list's row shape, or
    #: `{"unusable": why}` for a candidate that cannot be a pick.
    entries: dict[str, dict[str, Any]] = field(default_factory=dict)

    def to_json(self) -> dict[str, Any]:
        return {
            "version": CACHE_VERSION,
            "hub": {"address": self.hub_address, "label": self.hub_label},
            "rankedAt": self.ranked_at.isoformat(),
            "classes": self.classes,
            "entries": self.entries,
        }

    @classmethod
    def from_json(cls, raw: Any) -> Ranking | None:
        if not isinstance(raw, dict) or raw.get("version") != CACHE_VERSION:
            return None
        hub = raw.get("hub") or {}
        try:
            ranked_at = datetime.fromisoformat(str(raw["rankedAt"]))
        except (KeyError, ValueError):
            return None
        classes = raw.get("classes")
        entries = raw.get("entries")
        if not isinstance(hub, dict) or not isinstance(classes, dict):
            return None
        return cls(
            hub_address=str(hub.get("address") or ""),
            hub_label=str(hub.get("label") or ""),
            ranked_at=ranked_at if ranked_at.tzinfo else ranked_at.replace(tzinfo=UTC),
            classes={str(k): list(v) for k, v in classes.items() if isinstance(v, list)},
            entries=dict(entries) if isinstance(entries, dict) else {},
        )


@dataclass(frozen=True)
class Hub:
    """The hub a ranking is asked of: where, and what it is called."""

    address: str
    label: str
    client: HubClient | None
    #: Why there is no client to ask, when there is none.
    problem: str | None = None


class StarterLive:
    """Single-flight ranking with an on-disk answer. One per Library."""

    def __init__(self, path: Path, *, clock: Callable[[], float] = time.time) -> None:
        self._path = path
        self._clock = clock
        self._ranking: Ranking | None = None
        self._loaded = False
        self._refresh: asyncio.Task[None] | None = None
        self._builds: dict[str, asyncio.Task[None]] = {}
        #: `(when, cause)` of the last attempt to rank that failed.
        self._failure: tuple[float, str] | None = None
        self._architectures: frozenset[str] | None = None

    # -- the request ------------------------------------------------------

    async def answer(
        self,
        hub: Hub,
        *,
        architectures: frozenset[str] | None,
        wait_seconds: float = CLICK_PATH_SECONDS,
    ) -> starter_mod.StarterList:
        """The list this request scores: the kept ranking, refreshed as due."""
        started = time.perf_counter()

        def left() -> float:
            return max(0.0, wait_seconds - (time.perf_counter() - started))

        if architectures is not None:
            self._architectures = architectures
        await self._load()
        notes: list[str] = []
        if hub.client is None:
            self._failure = (self._clock(), hub.problem or "No hub is switched on.")

        ranking = self._current(hub)
        if hub.client is not None:
            if ranking is None:
                if not self._failed_recently():
                    task = self._start_refresh(hub)
                    try:
                        await asyncio.wait_for(asyncio.shield(task), left())
                    except TimeoutError:
                        notes.append(
                            f"Ranking {hub.label}'s most downloaded models is taking longer "
                            f"than {wait_seconds:g} seconds. They show here when it finishes."
                        )
                    ranking = self._current(hub)
            elif self._stale(ranking) and not self._failed_recently():
                self._start_refresh(hub)

        if ranking is None:
            return starter_mod.StarterList(
                [],
                StarterSetSource.hub,
                [*self._failure_notes(), *notes],
                hub=hub.label,
                hub_reachable=False if self._failure else None,
            )

        rows = await self._picks(ranking, hub, architectures, left)
        if architectures is None:
            notes.append(
                "No engine's architecture list came with this request, so these were not "
                "checked against a llama.cpp build."
            )
        reachable = not (
            self._failure is not None and self._failure[0] >= ranking.ranked_at.timestamp()
        )
        if not reachable:
            notes = [*self._failure_notes(), *notes]
        parsed = starter_mod.entries(rows, notes=notes)
        return starter_mod.StarterList(
            parsed,
            StarterSetSource.hub,
            notes,
            ranked_at=ranking.ranked_at,
            hub=ranking.hub_label,
            hub_reachable=reachable,
        )

    async def aclose(self) -> None:
        tasks = [t for t in (self._refresh, *self._builds.values()) if t is not None]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    # -- picks per class --------------------------------------------------

    def _choices(
        self, ranking: Ranking, architectures: frozenset[str] | None
    ) -> list[tuple[str, dict[str, Any]]]:
        """Per class, the first candidate not known to be unusable here."""
        chosen: list[tuple[str, dict[str, Any]]] = []
        for size_class, _low, _high in ranking_mod.ALL_CLASSES:
            for candidate in ranking.classes.get(size_class) or []:
                if architectures is not None and candidate.get("architecture") not in architectures:
                    continue
                entry = ranking.entries.get(candidate.get("key", ""))
                if entry is not None and "unusable" in entry:
                    continue
                chosen.append((size_class, candidate))
                break
        return chosen

    async def _picks(
        self,
        ranking: Ranking,
        hub: Hub,
        architectures: frozenset[str] | None,
        left: Callable[[], float],
    ) -> list[dict[str, Any]]:
        """Each class's pick, building the entries this request needs."""
        for _ in range(ranking_mod.CANDIDATES_KEPT):
            missing = [
                (size_class, candidate)
                for size_class, candidate in self._choices(ranking, architectures)
                if candidate["key"] not in ranking.entries
            ]
            if not missing or hub.client is None or left() <= 0:
                break
            known = len(ranking.entries)
            tasks = [
                self._start_build(ranking, hub, size_class, candidate)
                for size_class, candidate in missing
            ]
            done, _pending = await asyncio.wait(
                [asyncio.ensure_future(asyncio.shield(t)) for t in tasks], timeout=left()
            )
            if len(done) < len(tasks) or any(t.cancelled() or t.exception() for t in done):
                break
            if len(ranking.entries) == known:
                break  # the hub did not answer; the next request tries again
        return [
            ranking.entries[candidate["key"]]
            for _size_class, candidate in self._choices(ranking, architectures)
            if candidate["key"] in ranking.entries
        ]

    def _start_build(
        self, ranking: Ranking, hub: Hub, size_class: str, candidate: dict[str, Any]
    ) -> asyncio.Task[None]:
        key = candidate["key"]
        running = self._builds.get(key)
        if running is not None and not running.done():
            return running
        task = asyncio.create_task(self._build(ranking, hub, size_class, candidate))
        self._builds[key] = task
        return task

    async def _build(
        self,
        ranking: Ranking,
        hub: Hub,
        size_class: str,
        candidate: dict[str, Any],
        previous: dict[str, Any] | None = None,
    ) -> None:
        assert hub.client is not None
        try:
            entry, why_not = await ranking_mod.build_entry(
                hub.client, candidate, size_class=size_class, hub=hub.label, previous=previous
            )
        except HubError as exc:
            # The hub, not the model: nothing is remembered, and the next
            # request tries again.
            log.warning("starter: %s could not be read (%s)", candidate.get("baseModel"), exc)
            return
        ranking.entries[candidate["key"]] = entry if entry is not None else {"unusable": why_not}
        if ranking is self._ranking:
            await self._save()

    # -- the refresh ------------------------------------------------------

    def _start_refresh(self, hub: Hub) -> asyncio.Task[None]:
        if self._refresh is None or self._refresh.done():
            self._refresh = asyncio.create_task(self._rank(hub))
        return self._refresh

    async def _rank(self, hub: Hub) -> None:
        """One listing call, then each class's pick for the last engine seen."""
        assert hub.client is not None
        try:
            listing = await ranking_mod.list_ranked(hub.client)
        except HubError as exc:
            log.warning("starter: %s could not be ranked (%s)", hub.label, exc)
            self._failure = (self._clock(), str(exc))
            await self._save()
            return
        previous = self._current(hub)
        ranking = Ranking(
            hub_address=hub.address,
            hub_label=hub.label,
            ranked_at=datetime.fromtimestamp(self._clock(), tz=UTC),
            classes=ranking_mod.classes_of(listing),
        )
        before = previous.entries if previous is not None else {}

        async def one(size_class: str) -> None:
            for candidate in ranking.classes.get(size_class) or []:
                if (
                    self._architectures is not None
                    and candidate.get("architecture") not in self._architectures
                ):
                    continue
                old = before.get(candidate["key"])
                await self._build(
                    ranking,
                    hub,
                    size_class,
                    candidate,
                    previous=old if old is not None and "unusable" not in old else None,
                )
                entry = ranking.entries.get(candidate["key"])
                if entry is None or "unusable" not in entry:
                    return

        await asyncio.gather(*(one(name) for name, _low, _high in ranking_mod.ALL_CLASSES))
        self._ranking = ranking
        self._failure = None
        await self._save()

    # -- state ------------------------------------------------------------

    def _current(self, hub: Hub) -> Ranking | None:
        """The kept ranking, if it is of this hub: another hub's models are
        never offered as this one's."""
        ranking = self._ranking
        if ranking is None or ranking.hub_address != hub.address:
            return None
        return ranking

    def _stale(self, ranking: Ranking) -> bool:
        return self._clock() - ranking.ranked_at.timestamp() >= FRESH_SECONDS

    def _failed_recently(self) -> bool:
        return self._failure is not None and self._clock() - self._failure[0] < RETRY_SECONDS

    def _failure_notes(self) -> list[str]:
        return [self._failure[1]] if self._failure is not None else []

    async def _load(self) -> None:
        if self._loaded:
            return
        self._loaded = True
        try:
            text = await asyncio.to_thread(self._path.read_text, encoding="utf-8")
        except FileNotFoundError:
            return
        except OSError as exc:
            log.warning("starter: could not read %s (%s); ranking again", self._path, exc)
            return
        try:
            raw = json.loads(text)
        except ValueError as exc:
            log.warning("starter: %s is not JSON (%s); ranking again", self._path, exc)
            return
        self._ranking = Ranking.from_json(raw)
        failure = raw.get("lastFailure") if isinstance(raw, dict) else None
        if isinstance(failure, dict) and isinstance(failure.get("at"), int | float):
            self._failure = (float(failure["at"]), str(failure.get("cause") or ""))

    async def _save(self) -> None:
        document: dict[str, Any] = (
            self._ranking.to_json() if self._ranking is not None else {"version": CACHE_VERSION}
        )
        if self._failure is not None:
            document["lastFailure"] = {"at": self._failure[0], "cause": self._failure[1]}
        text = json.dumps(document, indent=1, sort_keys=True)
        try:
            await asyncio.to_thread(self._path.parent.mkdir, parents=True, exist_ok=True)
            await asyncio.to_thread(write_private_text, self._path, text)
        except OSError as exc:
            # Kept in memory still; the next start ranks again.
            log.warning("starter: could not write %s (%s)", self._path, exc)


def architectures_param(value: str | Iterable[str] | None) -> frozenset[str] | None:
    """`a,b,c` (or repeated values) -> a set; nothing sent -> None."""
    if value is None:
        return None
    parts = [value] if isinstance(value, str) else list(value)
    names = {name.strip() for part in parts for name in part.split(",") if name.strip()}
    return frozenset(names) if names else None
