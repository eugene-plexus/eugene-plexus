"""The starter set: a handful of models, and which one this machine takes.

A first install stalls at "which of the four hundred thousand models on
that site do I want". Discovery, fit scoring and the quant table all
answer *once you have a candidate*; nothing answered the question before
that, and a person with no candidate cannot use a search box.

## Where the list comes from

From the hub, ranked when the Library is asked (row 80, Troy's rule of
2026-12-08: no model kind or provider uses a curated list).
`starter_ranking` ranks the hub's listing and reads each pick's header;
`starter_live` keeps that answer on disk for a day. This module scores a
list against one machine, wherever the list came from.

An expert's own list stays: `starterModelsFile` points at a YAML file of
the same rows (`source: configured`), and the hub is not asked. An empty
list there is a valid answer meaning "recommend nothing" -- which is what
a client must render as *find a model* rather than as a bug.

## The recommendation

The largest entry that fits **entirely** in GPU memory at the scored
context -- `catalogue.recommend()`'s rule, one level up: partial offload
is a decision someone should make knowingly rather than inherit from a
default, and the first model a person ever runs is the worst possible
place to hand them one that pages to host memory at three tokens a
second.

One exception, and it is measured rather than argued (moe-aware-fit
§0): a mixture-of-experts entry may be recommended where it runs with
its experts in system memory. llama.cpp keeps the rest on the card, and
the 30B-A3B decodes at 46 tok/s on an 8 GB card where a dense 27B spilled
by whole layers decodes at 4.9. It wins only over a dense entry of a
smaller size class, so a card that holds the dense 30B still gets it.

With no graphics card (S80-C4) the rule is a size rule, said as one: the
largest dense entry with a file of `starterCpuMaxFileGiB` or less that
fits in memory, or a MoE with 3B or fewer active parameters.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path, PurePosixPath
from typing import Any

import yaml

from . import fit as fit_mod
from ._generated.models import (
    AlreadyOwned,
    EligibilityCandidate,
    FitOffload,
    FitVerdict,
    KvCacheType,
    MatchedOn,
    MemoryBudget,
    ModelFormat,
    ModelStatus,
    StarterModel,
    StarterRecommendation,
    StarterSet,
    StarterSetSource,
)
from .formats import gguf
from .store import StateStore

log = logging.getLogger(__name__)

GIB = 1024**3

CPU_MAX_FILE_GIB = 5
"""S80-C4's default for `starterCpuMaxFileGiB`: the largest file a machine
with no graphics card is offered first. A size rule, not a speed."""

CPU_MOE_MAX_ACTIVE = 3_000_000_000
"""A MoE entry whose active parameters are at most this may be the pick on
a machine with no graphics card: the processor computes only those."""

OPEN_LICENCES = frozenset(
    {
        "apache-2.0",
        "mit",
        "bsd-2-clause",
        "bsd-3-clause",
        "cc-by-4.0",
        "cc-by-sa-4.0",
        "gemma",
        "llama3.1",
        "llama3.2",
        "llama3.3",
        "llama4",
        "qwen",
    }
)
"""The common open licences, for wording only (S80-C3): an entry outside
this set is marked "read the licence before commercial use" on the card.
Never a filter."""


def is_open_licence(licence: str | None) -> bool:
    return bool(licence) and str(licence).lower() in OPEN_LICENCES


SIZE_CLASSES: list[tuple[str, int, int]] = [
    # (name, min parameters inclusive, max exclusive). Total parameters,
    # not active: every expert of a mixture-of-experts model is resident,
    # so 30B-A3B occupies a 30B's worth of memory. Here rather than in
    # the review because the recommendation compares classes too, and
    # the review imports this module.
    ("4B", 2_500_000_000, 6_000_000_000),
    ("8B", 6_000_000_000, 11_000_000_000),
    ("14B", 11_000_000_000, 20_000_000_000),
    ("30B", 20_000_000_000, 40_000_000_000),
    ("70B", 40_000_000_000, 90_000_000_000),
]

MOE_CLASSES: list[tuple[str, int, int]] = [
    # One class, where a small card gains most: call B's "the difference
    # between a 4-8B model and a 30B one". A 70B-class MoE is not a first
    # model, because the download alone is 40 GB or more.
    ("30B MoE", 20_000_000_000, 40_000_000_000),
]


def size_rank(parameters: int | None) -> int:
    """How many size classes begin at or below this parameter count.

    Comparable across dense and MoE entries, because both classes are cut
    at total parameters. -1 when unknown, so an entry with no count never
    outranks one that has one.
    """
    if parameters is None:
        return -1
    return sum(1 for _name, low, _high in SIZE_CLASSES if low <= parameters)


def is_moe(model: StarterModel) -> bool:
    """Measured, never read off a name: the fit's expert bytes."""
    return bool(model.fit and model.fit.expertBytes)


def _runs_here(model: StarterModel) -> bool:
    """Entirely on the card, or a MoE entry with its experts in RAM.

    `offload: experts` is set only on a `tight` or `split` verdict, which
    already means the card and system memory together hold the model. So
    `no` is never a candidate, and that is what "when RAM allows" (call B)
    comes to.
    """
    if model.fit is None:
        return False
    if model.fit.verdict is FitVerdict.fits:
        return True
    return is_moe(model) and model.fit.offload is FitOffload.experts


@dataclass(frozen=True)
class StarterEntry:
    """One row of the file, before any machine is involved.

    A typed carrier so a renamed key in the YAML fails where it is read
    rather than becoming a silently absent field three layers later.
    """

    size_class: str
    base_model: str
    repo: str
    file: str
    label: str
    size_bytes: int
    why: str
    parameters: int | None = None
    architecture: str | None = None
    context_length: int | None = None
    license: str | None = None
    downloads_30d: int | None = None
    expert_bytes: int | None = None
    active_parameters: int | None = None
    shape: fit_mod.ModelShape = field(default_factory=fit_mod.ModelShape)


@dataclass(frozen=True)
class StarterList:
    entries: list[StarterEntry]
    source: StarterSetSource
    notes: list[str]
    ranked_at: datetime | None = None
    hub: str | None = None
    hub_reachable: bool | None = None


def load(path: str) -> StarterList:
    """Read an operator's own list, the file `starterModelsFile` names.

    Never raises. A file an operator pointed at and then broke must
    degrade to "no recommendation, and here is why" -- `degraded-mode-
    required` applied to a data file: the Discover screen still has a
    search box, and a traceback on the way to it would take that away
    too. Keys this version does not read (a `reviewed:` date or an
    `engine:` line from an older list) are ignored.
    """
    notes: list[str] = []
    source = StarterSetSource.configured
    target = Path(path)

    try:
        raw = yaml.safe_load(target.read_text(encoding="utf-8")) or {}
    except FileNotFoundError:
        notes.append(f"No starter list at {target}. Nothing is recommended; search is the way in.")
        return StarterList([], source, notes)
    except Exception as exc:
        notes.append(f"The starter list at {target} could not be read ({exc}).")
        return StarterList([], source, notes)

    if not isinstance(raw, dict):
        notes.append(f"The starter list at {target} is not a mapping.")
        return StarterList([], source, notes)

    return StarterList(entries(raw.get("classes") or [], notes=notes), source, notes)


def entries(rows: Any, *, notes: list[str]) -> list[StarterEntry]:
    """Rows of the list's shape, the ones that can be scored."""
    found: list[StarterEntry] = []
    for index, item in enumerate(rows if isinstance(rows, list) else []):
        entry = _entry(item, index=index, notes=notes)
        if entry is not None:
            found.append(entry)
    return found


def _entry(item: Any, *, index: int, notes: list[str]) -> StarterEntry | None:
    if not isinstance(item, dict):
        notes.append(f"Entry {index} of the starter list is not a mapping; skipped.")
        return None
    rec = item.get("recommended")
    rec = rec if isinstance(rec, dict) else {}
    missing = [
        key
        for key, value in (
            ("class", item.get("class")),
            ("baseModel", item.get("baseModel")),
            ("repo", item.get("repo")),
            ("recommended.file", rec.get("file")),
            ("recommended.sizeBytes", rec.get("sizeBytes")),
        )
        if not value
    ]
    if missing:
        notes.append(f"Entry {index} of the starter list is missing {', '.join(missing)}; skipped.")
        return None

    raw_evidence = item.get("evidence")
    evidence: dict[str, Any] = raw_evidence if isinstance(raw_evidence, dict) else {}
    raw_shape = item.get("shape")
    shape_raw: dict[str, Any] = raw_shape if isinstance(raw_shape, dict) else {}
    return StarterEntry(
        size_class=str(item["class"]),
        base_model=str(item["baseModel"]),
        repo=str(item["repo"]),
        file=str(rec["file"]),
        label=str(rec.get("label") or PurePosixPath(str(rec["file"])).stem),
        size_bytes=int(rec["sizeBytes"]),
        why=str(item.get("why") or ""),
        parameters=_as_int(item.get("parameters")),
        architecture=_str_or_none(item.get("architecture")),
        context_length=_as_int(item.get("contextLength")),
        license=_str_or_none(item.get("license")),
        downloads_30d=_as_int(evidence.get("downloads30d")),
        # Measured from the file's tensor table. Absent reads as unknown
        # and so as dense for the pick: nothing is guessed from a name.
        expert_bytes=_as_int(rec.get("expertBytes")),
        active_parameters=_as_int(rec.get("activeParameters")),
        shape=fit_mod.ModelShape(
            block_count=_as_int(shape_raw.get("blockCount")),
            attention_layers=_as_int(shape_raw.get("attentionLayers")),
            head_count_kv=_as_int(shape_raw.get("headCountKv")),
            key_length=_as_int(shape_raw.get("keyLength")),
            value_length=_as_int(shape_raw.get("valueLength")),
            embedding_length=_as_int(shape_raw.get("embeddingLength")),
            head_count=_as_int(shape_raw.get("headCount")),
            context_length=_as_int(item.get("contextLength")),
            parameters=_as_int(item.get("parameters")),
            layers=fit_mod.decode_layers(shape_raw.get("layerRuns")),
        ),
    )


def build(
    starter: StarterList,
    *,
    budget: MemoryBudget,
    context_length: int,
    kv_cache_type: KvCacheType,
    store: StateStore | None = None,
    cpu_max_file_gib: float = CPU_MAX_FILE_GIB,
) -> StarterSet:
    """Score every entry against one machine, and pick one.

    Pure but for the store lookup, so the states a 32 GB card, a laptop
    and an empty list each produce are assertable without a process.
    """
    models = [
        _score(entry, budget=budget, context_length=context_length, kv=kv_cache_type, store=store)
        for entry in starter.entries
    ]
    recommended = recommend(
        models,
        context_length=context_length,
        budget=budget,
        cpu_max_file_gib=cpu_max_file_gib,
        active={e.size_class: e.active_parameters for e in starter.entries},
    )
    return StarterSet(
        rankedAt=starter.ranked_at,
        hub=starter.hub,
        hubReachable=starter.hub_reachable,
        source=starter.source,
        models=models,
        recommended=recommended,
        notes=list(starter.notes),
    )


def _score(
    entry: StarterEntry,
    *,
    budget: MemoryBudget,
    context_length: int,
    kv: KvCacheType,
    store: StateStore | None,
) -> StarterModel:
    fit = fit_mod.compute(
        weights_bytes=entry.size_bytes,
        budget=budget,
        context_length=context_length,
        shape=entry.shape,
        kv_cache_type=kv,
        expert_bytes=entry.expert_bytes,
    )
    return StarterModel(
        sizeClass=entry.size_class,
        baseModel=entry.base_model,
        repo=entry.repo,
        file=entry.file,
        label=entry.label,
        sizeBytes=entry.size_bytes,
        parameters=entry.parameters,
        architecture=entry.architecture,
        contextLength=entry.context_length,
        license=entry.license,
        openLicense=is_open_licence(entry.license),
        why=entry.why,
        downloads30d=entry.downloads_30d,
        fit=fit,
        maxContextLength=fit_mod.max_context_that_fits(
            weights_bytes=entry.size_bytes,
            budget=budget,
            shape=entry.shape,
            kv_cache_type=kv,
        ),
        maxContextExpertsInRam=fit_mod.max_context_experts_in_ram(
            weights_bytes=entry.size_bytes,
            expert_bytes=entry.expert_bytes,
            budget=budget,
            shape=entry.shape,
            kv_cache_type=kv,
        ),
        alreadyOwned=_owned(entry, store) if store is not None else None,
        # Judged like any version (LS2): the starter set is GGUF, and its
        # label is the quant in the file's name.
        facts=EligibilityCandidate(
            id=f"starter:{entry.repo}:{entry.file}",
            format=ModelFormat.gguf,
            architecture=entry.architecture,
            quantization=gguf.quant_from_filename(PurePosixPath(entry.file).name),
            file=PurePosixPath(entry.file).name,
            sizeBytes=entry.size_bytes,
        ),
    )


def has_no_accelerator(budget: fit_mod.MemoryBudget) -> bool:
    """Is there genuinely no GPU on this machine?

    **Not `vramTotalBytes == 0`** (review §6.2 #28). That is also true of
    a machine whose card exists and whose size no vendor tool would
    state, and this function decides whether to *invert the whole
    recommendation* — so an Intel Arc owner opening Discover for the
    first time was handed the smallest model in the set, with a sentence
    explaining that their machine has no graphics card, on a machine
    built around one.

    `gpuCount` is the field that answers the question asked.
    """
    return (budget.gpuCount or 0) == 0 and not budget.unifiedMemory


def recommend(
    models: list[StarterModel],
    *,
    context_length: int,
    budget: MemoryBudget,
    cpu_max_file_gib: float = CPU_MAX_FILE_GIB,
    active: dict[str, int | None] | None = None,
) -> StarterRecommendation | None:
    """The largest that fits entirely, with the numbers said out loud.

    `None` only when the list is empty -- when nothing fits, the answer
    is still a recommendation object, carrying the sentence that says so
    and what to do instead. A silent absence would read as "we have no
    opinion", which is the opposite of what a machine too small for
    every entry needs to hear.
    """
    if not models:
        return None

    # **A machine we could not measure gets a sentence, not silence**
    # (review §6.2 #28, found by the live run). Every verdict here is
    # `unknown`, so nothing "fits" and the branch below would have said
    # *none of these fits entirely in 0 B* -- a number that is not a
    # number, about a card we can see and cannot size.
    if fit_mod.card_of_unknown_size(budget) and not budget.unifiedMemory:
        cards = budget.gpuCount or 1
        return StarterRecommendation(
            reason=(
                f"This machine has {cards} graphics card"
                f"{'' if cards == 1 else 's'} and nothing here would say how much memory "
                "it has, so none of these can be scored against it. Install the card's "
                "own tool (nvidia-smi, rocm-smi or xpu-smi) and reload, or pick from "
                "Discover using the size you know your card to be."
            )
        )

    fitting = [m for m in models if m.fit and m.fit.verdict is FitVerdict.fits]
    candidates = [m for m in models if _runs_here(m)]
    if not candidates:
        smallest = min(models, key=lambda m: m.sizeBytes)
        free = fit_mod.format_bytes(budget.vramFreeBytes or budget.ramAvailableBytes)
        return StarterRecommendation(
            reason=(
                f"None of these fits entirely in {free} at {context_length:,} tokens of "
                f"context. The smallest is {smallest.baseModel} at "
                f"{fit_mod.format_bytes(smallest.sizeBytes)}, which needs "
                f"{fit_mod.format_bytes(smallest.fit.requiredBytes if smallest.fit else None)}. "
                "A shorter context, or a smaller model from Discover, is the way in."
            )
        )

    if has_no_accelerator(budget) and fitting:
        return _cpu_pick(fitting, cpu_max_file_gib=cpu_max_file_gib, active=active or {})

    def largest(rows: list[StarterModel]) -> StarterModel | None:
        return max(rows, key=lambda m: (m.sizeBytes, m.parameters or 0)) if rows else None

    dense = largest([m for m in candidates if not is_moe(m)])
    moe = largest([m for m in candidates if is_moe(m)])
    # The dense rule stands, and a MoE entry displaces its pick only from
    # a larger size class. Between two entries of one class that both
    # fit, the dense one is the recommendation.
    pick = dense
    if moe is not None and (
        dense is None or size_rank(moe.parameters) > size_rank(dense.parameters)
    ):
        pick = moe
    assert pick is not None
    best = pick
    assert best.fit is not None
    if best.fit.verdict is not FitVerdict.fits:
        return _experts_in_ram(best, dense=dense, context_length=context_length, budget=budget)

    where = "GPU memory" if (budget.vramTotalBytes or 0) > 0 else "memory"
    reason = (
        f"{best.baseModel} is the largest of these that runs entirely in {where} with room "
        f"for {context_length:,} tokens of context: {best.label}, "
        f"{fit_mod.format_bytes(best.sizeBytes)} of weights plus "
        f"{fit_mod.format_bytes(best.fit.kvCacheBytes)} of KV cache, "
        f"{fit_mod.format_bytes(best.fit.requiredBytes)} in total against "
        f"{fit_mod.format_bytes(budget.vramFreeBytes or budget.ramAvailableBytes)} free."
    )
    if best.maxContextLength:
        reason += f" It fits up to {best.maxContextLength:,} tokens here."
    return StarterRecommendation(sizeClass=best.sizeClass, reason=reason)


def _cpu_pick(
    fitting: list[StarterModel], *, cpu_max_file_gib: float, active: dict[str, int | None]
) -> StarterRecommendation:
    """No graphics card (S80-C4): a size rule, said as one.

    The largest dense entry whose file is at most `cpu_max_file_gib` and
    that fits in memory. A MoE entry with 3B or fewer active parameters
    may win over a dense entry of a smaller size class, because the
    processor computes only the active ones. No speed is predicted.
    """
    limit = cpu_max_file_gib * GIB
    limit_words = f"{cpu_max_file_gib:g} GiB"

    def largest(rows: list[StarterModel]) -> StarterModel | None:
        return max(rows, key=lambda m: (m.sizeBytes, m.parameters or 0)) if rows else None

    dense = largest([m for m in fitting if not is_moe(m) and m.sizeBytes <= limit])
    moe = largest(
        [
            m
            for m in fitting
            if is_moe(m)
            and (active.get(m.sizeClass) or 0) > 0
            and (active.get(m.sizeClass) or 0) <= CPU_MOE_MAX_ACTIVE
        ]
    )
    rule = (
        "On a machine with no graphics card the processor computes every token. This is a "
        "size rule, not a measured speed: after the download, Benchmark measures the speed here."
    )
    if moe is not None and (
        dense is None or size_rank(moe.parameters) > size_rank(dense.parameters)
    ):
        used = active.get(moe.sizeClass) or 0
        return StarterRecommendation(
            sizeClass=moe.sizeClass,
            reason=(
                f"{moe.baseModel} computes {used / 1e9:.1f}B of its parameters per token and "
                f"fits in memory: {moe.label}, {fit_mod.format_bytes(moe.sizeBytes)}. {rule}"
            ),
        )
    if dense is None:
        return StarterRecommendation(
            reason=(
                f"None of these has a file of {limit_words} or less that fits in memory here. "
                "Discover has smaller models."
            )
        )
    return StarterRecommendation(
        sizeClass=dense.sizeClass,
        reason=(
            f"{dense.baseModel} is the largest of these with a file of {limit_words} or less "
            f"that fits in memory: {dense.label}, {fit_mod.format_bytes(dense.sizeBytes)}. "
            f"{rule}"
        ),
    )


def _experts_in_ram(
    best: StarterModel,
    *,
    dense: StarterModel | None,
    context_length: int,
    budget: MemoryBudget,
) -> StarterRecommendation:
    """The words for a MoE pick that does not fit entirely.

    They say what sits where, with the sizes, and predict no speed: the
    profile builder is what measures one.
    """
    assert best.fit is not None
    experts = best.fit.expertBytes or 0
    on_card = best.fit.requiredBytes - experts
    reason = (
        f"{best.baseModel} runs here with its experts in system memory: {best.label}, "
        f"{fit_mod.format_bytes(best.sizeBytes)} of weights, of which "
        f"{fit_mod.format_bytes(experts)} are experts that llama.cpp keeps in system memory. "
        f"The rest, with {fit_mod.format_bytes(best.fit.kvCacheBytes)} of KV cache for "
        f"{context_length:,} tokens, takes {fit_mod.format_bytes(on_card)} "
        f"of the {fit_mod.format_bytes(budget.vramFreeBytes)} free on the card."
    )
    if dense is not None:
        reason += (
            f" The largest of these that fits entirely on the card is {dense.baseModel}, a "
            f"smaller model."
        )
    if best.maxContextExpertsInRam:
        reason += f" This way it fits up to {best.maxContextExpertsInRam:,} tokens."
    return StarterRecommendation(sizeClass=best.sizeClass, reason=reason)


def _owned(entry: StarterEntry, store: StateStore) -> AlreadyOwned | None:
    """Already on disk? Same rule as a catalogue candidate.

    Name and size, never a hash -- the library does not read 40 GB to
    answer a question about a download it is trying to avoid. Duplicated
    from `catalogue._owned` rather than shared because that one takes a
    `_Group` built from an upstream file list, and this has a row of the
    list; the two-line join is cheaper than the shared abstraction.
    """
    wanted = PurePosixPath(entry.file).name.lower()
    for model in store.list_models():
        if model.status is not ModelStatus.present:
            continue
        if PurePosixPath(model.path.replace("\\", "/")).name.lower() != wanted:
            continue
        if model.sizeBytes and abs(model.sizeBytes - entry.size_bytes) > 1024 * 1024:
            continue
        return AlreadyOwned(modelId=model.id, path=model.path, matchedOn=MatchedOn.name_and_size)
    return None


def _as_int(value: Any) -> int | None:
    return int(value) if isinstance(value, int) and not isinstance(value, bool) else None


def _str_or_none(value: Any) -> str | None:
    return value if isinstance(value, str) and value else None
