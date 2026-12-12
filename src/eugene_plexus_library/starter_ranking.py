"""The starter picks, ranked from the hub at request time (row 80).

Until row 80 a person accepted a monthly review of a shipped list. Troy's
rule of 2026-12-08 ends that: no model kind or provider uses a curated
list, and anything a source offers is downloadable the day it is
released. So the review's ranking moved here, and runs when the Library
is asked (`starter_live` keeps the answer for a day).

## What it ranks on, and what it refuses to rank on

**30-day downloads, and nothing else.** That is the community's
judgement rather than ours, it is a number anyone can check, and it is
the same rule `quants.py` follows in refusing to say which of `IQ2_S`
and `Q2_K` is *better*. There is no benchmark column, no leaderboard,
no invented score.

## The steps

1. **Rank.** One listing call, ranked by 30-day downloads, with
   `expand[]` carrying `gguf` and `cardData`. Aggregate the quant mirrors
   of one model by `base_model` -- `unsloth`, `bartowski`, `ggml-org` and
   the publisher's own repo are one candidate, not four -- and bucket by
   total parameter count.
2. **Filter** by what a first model is: a chat model (a chat template in
   the repo's `gguf` block), not specialised, not de-aligned.
3. **Choose the repo and the file** (S80-C1): the most downloaded repo
   whose card names the base model, with the quant nearest `Q4_K_M`.
   There is no publisher list. The file's own header gives the shape a
   fit needs and, for a MoE class, proves the experts.
4. **Prove it loads** against the caller's llama.cpp build: its
   architecture list rides on the request (`starter_live.pick`).

## What measuring the live hub corrected, against the design's §6.5

Four things, each of which would have produced a wrong list:

- **`pipeline_tag` cannot be a filter.** Adding `filter=text-generation`
  dropped the *second* most-downloaded GGUF repo on the hub, because
  that field is simply absent on many repos. The discriminator that
  works is the presence of a **chat template** in the repo's own `gguf`
  block, which also excludes the ASR, TTS, embedding and projector repos
  that rank in the top twenty.
- **`base_model` is sometimes a list of sixty.** One repo bundles
  every model it supports. A multi-valued `base_model` is not an
  aggregation key, so those entries are counted as their own candidate
  and flagged rather than merged into sixty families.
- **`gguf.total` is read off one file in the repo and is sometimes the
  wrong file.** A 27B repo reported 0.5B because the hub read its
  vision projector. So a class's parameter count is the **mode** of its
  contributors, never any single reading.
- **Capitalisation splits a family.** `google/gemma-4-E4B-it` and
  `google/gemma-4-e4b-it` are the same model named two ways by two
  publishers, and unnormalised they are two candidates with half the
  downloads each. Keys are case-folded; the display name is the most
  common spelling.

And one the row-80 build added (2026-12-12 listing): the second most
downloaded repo of a 27B was an abliterated finetune that names the
27B as its `base_model`. Its downloads count toward the model, which is
what people chose; the repo is never the one handed to a stranger.
"""

from __future__ import annotations

import collections
import logging
import re
from dataclasses import dataclass, field
from typing import Any

from . import catalogue as catalogue_mod
from . import fit as fit_mod
from . import preflight as preflight_mod
from . import starter as starter_mod
from .hub import HubClient, HubError

log = logging.getLogger(__name__)

# --- policy, all of it in one place ------------------------------------

ALL_CLASSES = [*starter_mod.SIZE_CLASSES, *starter_mod.MOE_CLASSES]
MOE_CLASS_NAMES = frozenset(name for name, _, _ in starter_mod.MOE_CLASSES)

LISTING_LIMIT = 100
"""One page of 100, as the review read. Measured 2026-12-12: 100 rows
fill the 4B, 8B, 14B, 30B and 30B MoE classes; no 70B ranks this deep."""

CANDIDATES_KEPT = 5
"""Per class, how many ranked candidates are kept, so a class whose
leader the caller's engine cannot load still has a pick."""

REPOS_TRIED = 3
"""How many repos of one candidate to open before settling. Bounded
because each one is a tree call; the first repo with a preferred K-quant
wins outright."""

ACTIVE_SUFFIX = re.compile(r"-a\d+(?:\.\d+)?b(?![a-z0-9])")
"""`-A3B`, `-A22B`: a name that states its active parameters. With an
architecture id containing `moe`, this makes a MoE *candidate*. Neither is
proof: `build_entry` refuses the class unless the file's own tensor table
has expert tensors."""

SPECIALISED = (
    # A first model is a general-purpose chat model. These are all
    # perfectly good models and none of them is the right answer to
    # "I have never run one of these before".
    "coder",
    "code-",
    "-ocr",
    "ocr-",
    "asr",
    "tts",
    "embed",
    "rerank",
    "guard",
    "math",
    "-vl-",
    "medical",
    "distill",
)

DE_ALIGNED = (
    # Not a judgement about whether these should exist. A *default*
    # recommendation is the one place this project's own choice shows,
    # and handing an abliterated model to someone who did not ask for
    # one is a choice we would be making for them.
    "abliterated",
    "uncensored",
    "heretic",
    "defiant",
    "unaligned",
    "nsfw",
)

TARGET_BITS_PER_WEIGHT = 4.8
"""Which quant a class offers -- roughly `Q4_K_M`, the community's
default trade. **One axis, not two:** the size class is what adapts to
the machine, and offering a stranger a choice of eleven quants at the
same moment is exactly what the plan's §0.5 measured as the wall. An
expert changes it in Discover, one click away."""


def _marked(name: str) -> str | None:
    lowered = name.lower()
    if any(token in lowered for token in SPECIALISED):
        return "specialised, not a general-purpose chat model"
    if any(token in lowered for token in DE_ALIGNED):
        return "a de-aligned derivative; never a default"
    return None


# --- the ranking -------------------------------------------------------


@dataclass
class Candidate:
    """One base model, with every repo that names it."""

    key: str
    names: collections.Counter[str] = field(default_factory=collections.Counter)
    downloads: int = 0
    repos: list[tuple[str, int]] = field(default_factory=list)
    parameters: collections.Counter[int] = field(default_factory=collections.Counter)
    architectures: collections.Counter[str] = field(default_factory=collections.Counter)
    licences: collections.Counter[str] = field(default_factory=collections.Counter)
    contexts: collections.Counter[int] = field(default_factory=collections.Counter)
    flags: set[str] = field(default_factory=set)

    @property
    def name(self) -> str:
        return self.names.most_common(1)[0][0] if self.names else self.key

    @property
    def parameter_count(self) -> int | None:
        """The mode, never a single reading.

        The hub's repo-level `gguf.total` comes off one file in the repo
        and is sometimes the wrong file: a measured 27B repo reported
        0.5B because the projector was read. Contributors agreeing is
        the only signal available without downloading something.
        """
        return _mode(self.parameters)

    @property
    def architecture(self) -> str | None:
        return _mode(self.architectures)

    @property
    def licence(self) -> str | None:
        return _mode(self.licences)

    @property
    def looks_moe(self) -> bool:
        """A candidate for a MoE class, by name or architecture. Not proof."""
        arch = str(self.architecture or "").lower()
        return "moe" in arch or bool(ACTIVE_SUFFIX.search(self.name.lower()))

    @property
    def size_class(self) -> str | None:
        total = self.parameter_count
        if total is None:
            return None
        classes = starter_mod.MOE_CLASSES if self.looks_moe else starter_mod.SIZE_CLASSES
        for name, low, high in classes:
            if low <= total < high:
                return name
        return None

    def repo_order(self) -> list[str]:
        """The repos a pick may come from, most downloaded first (S80-C1).

        Every repo here named this base model as its `base_model` (or is
        the model's own, when it names none), because that is how it was
        aggregated: a repo that names a different base never stands in.
        A repo whose own name marks it specialised or de-aligned counts
        toward the model's downloads and is never the one handed out.
        """
        return [
            repo for repo, _ in sorted(self.repos, key=lambda r: -r[1]) if _marked(repo) is None
        ]


def _mode[T](counter: collections.Counter[T]) -> T | None:
    """The most common value, or None. A helper because `most_common(1)`
    on an empty counter is an empty list and indexing it raises."""
    top = counter.most_common(1)
    return top[0][0] if top else None


def usable(entry: dict[str, Any]) -> tuple[bool, str | None]:
    """Is this repo a chat model anyone could launch? With the reason."""
    gguf = entry.get("gguf") or {}
    if not isinstance(gguf, dict) or not gguf:
        return False, "no GGUF metadata"
    if not gguf.get("chat_template"):
        # The discriminator that works. `pipeline_tag` does not: adding
        # `filter=text-generation` to the listing call dropped the
        # second most-downloaded GGUF repo on the hub, because many
        # repos simply do not carry the field.
        return False, "no chat template (a base model, or not a chat model at all)"
    gated = entry.get("gated")
    if gated not in (False, None, "false"):
        return False, f"gated ({gated})"
    if entry.get("private"):
        return False, "private"
    return True, None


def base_model(entry: dict[str, Any]) -> tuple[str | None, str | None]:
    """`(base model, flag)`. The repo's own id when it declares none."""
    card = entry.get("cardData") or {}
    value = card.get("base_model") if isinstance(card, dict) else None
    if isinstance(value, list):
        if len(value) == 1:
            value = value[0]
        elif len(value) > 1:
            # One measured repo lists sixty. That is a bundle, not a
            # derivative, and merging it into sixty families would move
            # its downloads into every one of them.
            return entry.get("id"), "declares many base models; counted as itself"
        else:
            value = None
    if isinstance(value, str) and "/" in value:
        return value, None
    return entry.get("id"), None


def rank(entries: list[dict[str, Any]]) -> tuple[dict[str, Candidate], list[dict[str, str]]]:
    """Aggregate a listing into candidates, and say what was dropped."""
    candidates: dict[str, Candidate] = {}
    dropped: list[dict[str, str]] = []

    for entry in entries:
        repo = str(entry.get("id") or "")
        ok, why = usable(entry)
        if not ok:
            dropped.append({"repo": repo, "why": why or "unusable"})
            continue

        base, flag = base_model(entry)
        if not base:
            dropped.append({"repo": repo, "why": "no identifiable model"})
            continue

        # Case-folded, because `gemma-4-E4B-it` and `gemma-4-e4b-it` are
        # one model spelled two ways by two publishers and unnormalised
        # they are two candidates with half the downloads each.
        key = base.lower()
        candidate = candidates.setdefault(key, Candidate(key=key))
        candidate.names[base] += 1
        downloads = int(entry.get("downloads") or 0)
        candidate.downloads += downloads
        candidate.repos.append((repo, downloads))
        if flag:
            candidate.flags.add(flag)

        gguf = entry.get("gguf") or {}
        if isinstance(gguf.get("total"), int):
            candidate.parameters[gguf["total"]] += 1
        if isinstance(gguf.get("architecture"), str):
            candidate.architectures[gguf["architecture"]] += 1
        if isinstance(gguf.get("context_length"), int):
            candidate.contexts[gguf["context_length"]] += 1
        card = entry.get("cardData") or {}
        if isinstance(card, dict) and isinstance(card.get("license"), str):
            candidate.licences[card["license"]] += 1

    for candidate in candidates.values():
        mark = _marked(candidate.name)
        if mark:
            candidate.flags.add(mark)
        if candidate.parameter_count is None:
            candidate.flags.add("no agreed parameter count")
        if candidate.architecture is None:
            candidate.flags.add("no architecture on the hub's GGUF block")
        if not candidate.repo_order():
            candidate.flags.add("every repo is specialised or de-aligned")

    return candidates, dropped


def by_class(candidates: dict[str, Candidate]) -> dict[str, list[Candidate]]:
    """Rankable candidates per size class, most downloaded first."""
    classes: dict[str, list[Candidate]] = {name: [] for name, _, _ in ALL_CLASSES}
    for candidate in candidates.values():
        size_class = candidate.size_class
        if size_class is None or candidate.flags:
            continue
        classes[size_class].append(candidate)
    for rows in classes.values():
        rows.sort(key=lambda c: (-c.downloads, c.key))
    return classes


def summary(candidate: Candidate) -> dict[str, Any]:
    """A candidate as the cache keeps it."""
    return {
        "key": candidate.key,
        "baseModel": candidate.name,
        "downloads30d": candidate.downloads,
        "repos": candidate.repo_order(),
        "parameters": candidate.parameter_count,
        "architecture": candidate.architecture,
        "license": candidate.licence,
        "contextLength": _mode(candidate.contexts),
    }


def why(size_class: str, downloads: int, hub: str) -> str:
    """One sentence: what put this entry here."""
    return (
        f"Most downloaded {size_class} chat model on {hub} in the last 30 days: "
        f"{downloads:,} downloads."
    )


# --- the repo, the file and its shape ----------------------------------


def quant_rank(label: str) -> int:
    """Which quant *family* a starter should prefer, lower first.

    Width alone is not enough, and the review's first run proved it: at a
    4.8-bit target it chose `IQ4_XS` for one class and `Q4_0` for
    another, both within 0.1 bits of `Q4_K_M` and neither the file a
    person should be handed first. An I-quant needs an importance matrix
    and is materially slower on CPU and on several GPU backends; `Q4_0`
    is a legacy layout kept for compatibility. The K-quants are what
    every current guide means by "the 4-bit one".
    """
    upper = label.upper()
    if any(token in upper for token in ("Q4_K_M", "Q4_K_L", "Q4_K_XL")):
        return 0
    if "_K_" in upper or upper.endswith("_K"):
        return 1
    return 2


def choose_quant(groups: list[Any], *, parameters: int | None) -> Any | None:
    """One quant per class: the preferred family nearest the target width.

    Bits per weight rather than a filename match for the width, because
    the naming schemes disagree (`Q4_K_M`, `UD-Q4_K_XL`, `IQ4_NL`) and
    the measured width is the one comparable number. A tie goes to the
    smaller file. A split quant is never a pick: the starter download is
    one file.
    """
    whole = [g for g in groups if len(g.files) == 1]
    if not whole:
        return None
    scored = [(g, fit_mod.bits_per_weight(g.size, parameters)) for g in whole]
    measured = [(g, bpw) for g, bpw in scored if bpw]
    if measured:
        return min(
            measured,
            key=lambda p: (quant_rank(p[0].label), abs(p[1] - TARGET_BITS_PER_WEIGHT), p[0].size),
        )[0]
    return min(whole, key=lambda g: (quant_rank(g.label), g.size))


async def pick_repo_and_quant(
    client: HubClient, repos: list[str], *, parameters: int | None
) -> tuple[str, Any] | None:
    """The repo and the file together (S80-C1).

    Repos in download order; the first that offers a preferred K-quant
    wins outright, otherwise the best of the repos tried. A repo that
    cannot be read is skipped rather than fatal -- there are others -- but
    when none of them answered, the hub's error is raised.
    """
    best: tuple[int, str, Any] | None = None
    tried = repos[:REPOS_TRIED]
    failed: list[HubError] = []
    for repo in tried:
        try:
            files = await client.tree(repo)
        except HubError as exc:
            log.warning("starter: could not list %s (%s)", repo, exc)
            failed.append(exc)
            continue
        groups, _projectors, _drafts, _other = catalogue_mod._gguf_groups(files)
        chosen = choose_quant(groups, parameters=parameters)
        if chosen is None:
            continue
        rank_ = quant_rank(chosen.label)
        if best is None or rank_ < best[0]:
            best = (rank_, repo, chosen)
        if rank_ == 0:
            break
    if best is None:
        if failed and len(failed) == len(tried):
            # Every repo tried failed to answer: the hub, not the model.
            # Raised so a caller does not remember the model as unusable.
            raise failed[-1]
        return None
    return best[1], best[2]


def active_parameters(meta: Any, parameters: int | None) -> int | None:
    """Parameters used per token by a MoE file, from its own KV block.

    The experts hold `blocks x expert_count x 3 x width x expert_ff`
    parameters (gate, up and down per expert); a token uses
    `expert_used_count` of them, and everything else. Counted in
    parameters, never bytes: a quant keeps the shared tensors at more
    bits, so a byte ratio reads a 3B-active model as 5B (measured on the
    2026-12-12 30B MoE pick). None when any term is missing or does not
    add up: the CPU rule never guesses a MoE small.
    """

    def number(suffix: str) -> int | None:
        value = meta.arch_key(suffix)
        return (
            value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else None
        )

    blocks, width = number("block_count"), number("embedding_length")
    count, used = number("expert_count"), number("expert_used_count")
    expert_ff = number("expert_feed_forward_length") or number("feed_forward_length")
    if not (parameters and blocks and width and count and used and expert_ff) or used > count:
        return None
    experts = blocks * count * 3 * width * expert_ff
    if experts >= parameters:
        return None
    return parameters - experts + experts * used // count


async def build_entry(
    client: HubClient,
    candidate: dict[str, Any],
    *,
    size_class: str,
    hub: str,
    previous: dict[str, Any] | None = None,
) -> tuple[dict[str, Any] | None, str | None]:
    """`(entry, None)` or `(None, why not)` for one ranked candidate.

    The entry has the shape of a row in an operator's `starterModelsFile`,
    so one parser reads both. Costs one tree call per repo tried, plus a
    ranged read of the chosen file's header (the KV block and the tensor
    table, about 1-11 MB) unless `previous` already read the same file.
    """
    parameters = candidate.get("parameters")
    picked = await pick_repo_and_quant(
        client, list(candidate.get("repos") or []), parameters=parameters
    )
    if picked is None:
        return None, "no repo of it offers a single-file GGUF quant"
    repo, chosen = picked
    file = chosen.files[0]
    moe_class = size_class in MOE_CLASS_NAMES

    entry: dict[str, Any] = {
        "class": size_class,
        "baseModel": candidate["baseModel"],
        "repo": repo,
        "why": why(size_class, int(candidate.get("downloads30d") or 0), hub),
        "license": candidate.get("license"),
        "parameters": parameters,
        "architecture": candidate.get("architecture"),
        "contextLength": candidate.get("contextLength"),
        "evidence": {"downloads30d": candidate.get("downloads30d")},
        "recommended": {"file": file.path, "label": chosen.label, "sizeBytes": chosen.size},
    }

    same_file = (
        previous is not None
        and previous.get("repo") == repo
        and (previous.get("recommended") or {}).get("file") == file.path
        and (previous.get("recommended") or {}).get("sizeBytes") == chosen.size
        and "shape" in previous
    )
    if same_file:
        assert previous is not None
        for key in ("architecture", "contextLength", "shape"):
            if key in previous:
                entry[key] = previous[key]
        for key in ("expertBytes", "activeParameters"):
            if key in previous["recommended"]:
                entry["recommended"][key] = previous["recommended"][key]
        return entry, None

    try:
        meta, _read = await preflight_mod.read_gguf_header(
            client, repo=repo, revision="main", path=file.path
        )
    except HubError as exc:
        if moe_class:
            # A MoE entry is proved by its tensor table, and there is none.
            return None, f"its header could not be read ({exc})"
        # A dense entry still works, scored with `basis: estimate`.
        log.warning("starter: could not read %s in %s (%s)", file.path, repo, exc)
        return entry, None

    if meta.is_embedding:
        return None, f"{chosen.label} in {repo} is an embedding model"
    if meta.expert_bytes is not None:
        entry["recommended"]["expertBytes"] = meta.expert_bytes
    if moe_class and not meta.expert_bytes:
        return None, f"{chosen.label} in {repo} has no expert tensors"
    active = active_parameters(meta, parameters)
    if active is not None and meta.expert_bytes:
        entry["recommended"]["activeParameters"] = active

    shape = preflight_mod.shape_from_gguf(meta)
    entry["architecture"] = meta.architecture or entry["architecture"]
    entry["contextLength"] = meta.context_length or entry["contextLength"]
    entry["shape"] = {
        k: v
        for k, v in {
            "blockCount": shape.block_count,
            "attentionLayers": shape.attention_layers,
            "headCountKv": shape.head_count_kv,
            "keyLength": shape.key_length,
            "valueLength": shape.value_length,
            "embeddingLength": shape.embedding_length,
            "headCount": shape.head_count,
            # Run-length `[count, heads, key, value, window]`. Present
            # only for the models whose layers differ from each other,
            # and load-bearing for exactly those: without it a current
            # 12B's KV cache reads 43x too large.
            "layerRuns": fit_mod.encode_layers(shape.layers),
        }.items()
        if v is not None
    }
    return entry, None


async def list_ranked(client: HubClient) -> list[dict[str, Any]]:
    """The one listing call. Raises `HubError` when the hub cannot answer."""
    return await client.list_models(limit=LISTING_LIMIT, pages=1)


def classes_of(entries: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """The listing, ranked, as the cache keeps it: per class, the leaders."""
    candidates, _dropped = rank(entries)
    return {
        name: [summary(c) for c in rows[:CANDIDATES_KEPT]]
        for name, rows in by_class(candidates).items()
    }
