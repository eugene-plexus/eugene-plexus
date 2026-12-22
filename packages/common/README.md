# `eugene-plexus-common`

Internal shared runtime primitives for the Eugene Plexus workspace:

- `_http` and `_machine_transport`: single-SSLContext HTTP clients, `trust_env` isolation, SPKI-pinned inter-machine TLS, and in-process ASGI dispatch for the unified per-host daemon.
- `tokens` and `security`: EdDSA/JWT token verification, secretbox envelopes, and auth helpers.
- `client_admission`, `body_limit`, `egress_guard`, `_private_files`, `gpu_probe`, `_build`.
