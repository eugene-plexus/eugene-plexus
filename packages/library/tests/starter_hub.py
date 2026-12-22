"""A hub that answers with the listing recorded on 2026-12-12 (row 80).

`fixtures/hub-starter-2026-12-12.json` holds one live listing call, the
file lists of the repos the ranking opened, and the KV block and tensor
sums of each picked file. This serves them the way the hub does: the
listing, `tree` pages, and HTTP Range reads of a GGUF header synthesised
from the recorded KV (with one tensor for the experts' bytes and one for
the rest). No network.
"""

from __future__ import annotations

import copy
import json
import re
import struct
from pathlib import Path
from typing import Any
from urllib.parse import unquote

import httpx

FIXTURE = Path(__file__).parent / "fixtures" / "hub-starter-2026-12-12.json"

T_UINT32, T_INT32, T_FLOAT32, T_BOOL, T_STRING, T_ARRAY, T_UINT64 = 4, 5, 6, 7, 8, 9, 10
I8 = 24


def recorded() -> dict[str, Any]:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def _string(text: str) -> bytes:
    raw = text.encode("utf-8")
    return struct.pack("<Q", len(raw)) + raw


def _scalar(value: Any) -> tuple[int, bytes]:
    if isinstance(value, bool):
        return T_BOOL, struct.pack("<?", value)
    if isinstance(value, int):
        if 0 <= value < 2**32:
            return T_UINT32, struct.pack("<I", value)
        return T_UINT64, struct.pack("<Q", value)
    if isinstance(value, float):
        return T_FLOAT32, struct.pack("<f", value)
    if isinstance(value, str):
        return T_STRING, _string(value)
    raise TypeError(f"no GGUF encoding for {value!r}")


def _value(value: Any) -> bytes:
    if isinstance(value, list):
        if not value:
            return struct.pack("<IIQ", T_ARRAY, T_INT32, 0)
        if isinstance(value[0], bool):
            kind, body = T_BOOL, b"".join(struct.pack("<?", v) for v in value)
        elif isinstance(value[0], int):
            kind, body = T_INT32, b"".join(struct.pack("<i", v) for v in value)
        elif isinstance(value[0], float):
            kind, body = T_FLOAT32, b"".join(struct.pack("<f", v) for v in value)
        else:
            kind, body = T_STRING, b"".join(_string(str(v)) for v in value)
        return struct.pack("<IIQ", T_ARRAY, kind, len(value)) + body
    kind, body = _scalar(value)
    return struct.pack("<I", kind) + body


def gguf_header(kv: dict[str, Any], *, tensor_bytes: int, expert_bytes: int) -> bytes:
    """A GGUF's KV block and tensor table, with no tensor data."""
    tensors = [("blk.0.attn_q.weight", tensor_bytes - expert_bytes)]
    if expert_bytes:
        tensors.append(("blk.0.ffn_up_exps.weight", expert_bytes))
    body = bytearray(b"GGUF")
    body += struct.pack("<IQQ", 3, len(tensors), len(kv))
    for key, value in kv.items():
        body += _string(key) + _value(value)
    offset = 0
    for name, size in tensors:
        body += _string(name) + struct.pack("<I", 1) + struct.pack("<Q", size)
        body += struct.pack("<IQ", I8, offset)
        offset += size
    return bytes(body)


class FakeHub:
    """The recorded hub, as an `httpx.MockTransport` handler.

    `down` makes every call fail to connect; `calls` counts what was asked,
    so a test can say "the hub was not asked"."""

    def __init__(self, data: dict[str, Any] | None = None) -> None:
        self.data = copy.deepcopy(data if data is not None else recorded())
        self.down = False
        self.calls: list[str] = []

    @property
    def listings(self) -> int:
        return sum(1 for c in self.calls if c == "listing")

    @property
    def header_reads(self) -> int:
        return sum(1 for c in self.calls if c.startswith("range "))

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handle)

    def handle(self, request: httpx.Request) -> httpx.Response:
        path = unquote(request.url.path)
        if self.down:
            self.calls.append(f"refused {path}")
            raise httpx.ConnectError("no route to host", request=request)
        if path == "/api/models":
            self.calls.append("listing")
            limit = int(request.url.params.get("limit") or 100)
            return httpx.Response(200, json=self.data["listing"][:limit])
        tree = re.fullmatch(r"/api/models/(.+)/tree/main", path)
        if tree:
            repo = tree.group(1)
            self.calls.append(f"tree {repo}")
            files = self.data["trees"].get(repo)
            if files is None:
                return httpx.Response(401, json={"error": "Invalid username or password."})
            return httpx.Response(
                200,
                json=[
                    {
                        "type": "file",
                        "path": f["path"],
                        "size": f["size"],
                        "lfs": {"oid": f.get("sha256") or "0" * 64, "size": f["size"]},
                    }
                    for f in files
                ],
            )
        resolve = re.fullmatch(r"/(.+?/.+?)/resolve/main/(.+)", path)
        if resolve:
            key = f"{resolve.group(1)}/{resolve.group(2)}"
            self.calls.append(f"range {key}")
            header = self.data["headers"].get(key)
            if header is None:
                return httpx.Response(404)
            raw = gguf_header(
                header["kv"],
                tensor_bytes=header["tensorBytes"],
                expert_bytes=header["expertBytes"] or 0,
            )
            first, last = map(int, request.headers["Range"].removeprefix("bytes=").split("-"))
            return httpx.Response(206, content=raw[first : last + 1])
        return httpx.Response(401, json={"error": "Invalid username or password."})


def row(
    repo: str,
    *,
    base: str | list[str] | None,
    total: int,
    downloads: int,
    architecture: str = "qwen35",
    licence: str | None = "apache-2.0",
    chat: bool = True,
) -> dict[str, Any]:
    """One listing row, shaped like the hub's."""
    card: dict[str, Any] = {}
    if base is not None:
        card["base_model"] = base
    if licence is not None:
        card["license"] = licence
    gguf: dict[str, Any] = {"architecture": architecture, "context_length": 262144, "total": total}
    if chat:
        gguf["chat_template"] = "{{ messages }}"
    return {"id": repo, "downloads": downloads, "gguf": gguf, "cardData": card, "gated": False}


def recorded_list() -> Any:
    """The five picks the 2026-12-12 ranking built, as a starter list."""
    from eugene_plexus_library import starter
    from eugene_plexus_library._generated.models import StarterSetSource

    notes: list[str] = []
    rows = list(recorded()["picks"].values())
    return starter.StarterList(starter.entries(rows, notes=notes), StarterSetSource.hub, notes)
