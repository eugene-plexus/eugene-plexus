"""Row 78: the end of a file changes, and an upload completes without naming its parts.

Both serve the gateway's Gemini door: a cached content keeps its name when its ttl is
patched, and a Gemini resumable upload's client never sees a part id.
"""

from __future__ import annotations

from collections.abc import Callable

from .conftest import Caller, Clock


def _start(caller: Caller, size: int) -> str:
    made = caller.post(
        "/v1/uploads",
        json={"filename": "big.bin", "purpose": "user_data", "bytes": size},
    )
    assert made.status_code == 201, made.text
    return str(made.json()["id"])


def _part(caller: Caller, upload: str, data: bytes) -> None:
    added = caller.post(
        f"/v1/uploads/{upload}/parts",
        content=data,
        headers={**caller.headers, "Content-Type": "application/octet-stream"},
    )
    assert added.status_code == 201, added.text


def _patch(caller: Caller, file_id: str, body: dict) -> object:
    return caller.client.patch(f"/v1/files/{file_id}", json=body, headers=caller.headers)


def test_an_upload_completes_without_naming_its_parts_and_joins_them_in_order(
    as_owner: Callable[[str], Caller],
) -> None:
    alice = as_owner("person:alice")
    pieces = [b"first-" * 100, b"second-" * 100, b"third"]
    upload = _start(alice, sum(len(p) for p in pieces))
    for piece in pieces:
        _part(alice, upload, piece)
    done = alice.post(f"/v1/uploads/{upload}/complete", json={})
    assert done.status_code == 200, done.text
    file_id = done.json()["file"]["id"]
    assert alice.get(f"/v1/files/{file_id}/content").content == b"".join(pieces)


def test_completing_without_parts_still_refuses_an_upload_with_none(
    as_owner: Callable[[str], Caller],
) -> None:
    alice = as_owner("person:alice")
    upload = _start(alice, 5)
    refused = alice.post(f"/v1/uploads/{upload}/complete", json={})
    assert refused.status_code == 400
    assert "part" in refused.json()["detail"]["detail"].lower()


def test_the_owner_changes_a_files_end_and_nobody_else_can(
    as_owner: Callable[[str], Caller], clock: Clock
) -> None:
    alice = as_owner("person:alice")
    bob = as_owner("person:bob")
    kept = alice.upload(b"cache", expiresAfterSeconds=10).json()
    assert kept["expiresAt"] == kept["createdAt"] + 10

    longer = _patch(alice, kept["id"], {"expiresAfterSeconds": 100})
    assert longer.status_code == 200, longer.text
    now = int(clock.now)
    assert longer.json()["expiresAt"] == now + 100
    assert longer.json()["id"] == kept["id"]
    clock.advance(50)
    assert alice.get(f"/v1/files/{kept['id']}").status_code == 200

    # Another owner's file is the 404 of one that does not exist.
    mine = _patch(bob, kept["id"], {"expiresAfterSeconds": 5})
    none = _patch(bob, "file-" + "0" * 24, {"expiresAfterSeconds": 5})
    assert mine.status_code == none.status_code == 404
    assert alice.get(f"/v1/files/{kept['id']}").json()["expiresAt"] == now + 100

    # A file with no end can be given one, and the bounds are the upload's.
    forever = alice.upload(b"kept").json()
    assert "expiresAt" not in forever
    assert _patch(alice, forever["id"], {"expiresAfterSeconds": 60}).status_code == 200
    for bad in (0, 2592001, "soon", None):
        assert _patch(alice, forever["id"], {"expiresAfterSeconds": bad}).status_code == 400
    assert _patch(alice, forever["id"], {}).status_code == 400

    # An ended file cannot be revived.
    clock.advance(500)
    assert _patch(alice, kept["id"], {"expiresAfterSeconds": 100}).status_code == 404


def test_completing_again_without_parts_answers_with_the_finished_file(
    as_owner: Callable[[str], Caller],
) -> None:
    """The Gemini client retries `finalize` when the answer to the first was lost."""
    alice = as_owner("person:alice")
    bob = as_owner("person:bob")
    upload = _start(alice, 4)
    _part(alice, upload, b"abcd")
    first = alice.post(f"/v1/uploads/{upload}/complete", json={})
    assert first.status_code == 200, first.text
    again = alice.post(f"/v1/uploads/{upload}/complete", json={})
    assert again.status_code == 200, again.text
    assert again.json()["file"]["id"] == first.json()["file"]["id"]
    assert alice.get("/v1/files").json()["data"].__len__() == 1
    # Not another owner's, and not when the parts are named: OpenAI's completes once.
    assert bob.post(f"/v1/uploads/{upload}/complete", json={}).status_code == 404
    part = alice.post(
        f"/v1/uploads/{upload}/parts",
        content=b"x",
        headers={**alice.headers, "Content-Type": "application/octet-stream"},
    )
    assert part.status_code == 400 and part.json()["detail"]["title"] == "Upload not pending"
    named = alice.post(f"/v1/uploads/{upload}/complete", json={"partIds": ["part_" + "0" * 24]})
    assert named.status_code == 400


def test_completing_again_is_the_files_answer_only_while_the_file_lives(
    as_owner: Callable[[str], Caller], clock: Clock
) -> None:
    """A retried finalize after the file ended or was deleted is the 404 of a missing file,
    not a 200 for a file the sweep has yet to remove."""
    alice = as_owner("person:alice")
    ended = _start(alice, 4)
    _part(alice, ended, b"abcd")
    made = alice.post(f"/v1/uploads/{ended}/complete", json={}).json()["file"]
    assert _patch(alice, made["id"], {"expiresAfterSeconds": 10}).status_code == 200
    assert alice.post(f"/v1/uploads/{ended}/complete", json={}).status_code == 200
    clock.advance(11)
    gone = alice.post(f"/v1/uploads/{ended}/complete", json={})
    assert gone.status_code == 404, gone.text
    assert gone.json()["detail"]["detail"].startswith("No such file")

    deleted = _start(alice, 4)
    _part(alice, deleted, b"abcd")
    file_id = alice.post(f"/v1/uploads/{deleted}/complete", json={}).json()["file"]["id"]
    assert alice.delete(f"/v1/files/{file_id}").status_code == 200
    again = alice.post(f"/v1/uploads/{deleted}/complete", json={})
    assert again.status_code == 404, again.text
