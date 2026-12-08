1. In the console's Home page, find **Use it from your apps**.
2. Under **Key permissions and limits**, fill in **What is it for?**, for example "Codex on the laptop", and press **Make a key**. Copy it now: it is shown once and not stored.
3. Choose the model, then press **Codex**, **Claude Code**, **Gemini CLI** or **Google GenAI SDK** under **Set up**.
4. Put what it shows in place:
   - **Codex:** the block goes in `~/.codex/config.toml`, and the key in the `EUGENE_API_KEY` environment variable, set where you start Codex. Never put the key in the file.
   - **Claude Code:** set the environment variables it lists: `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_MODEL`, and, when the model's window is known, its window and reply limit.
   - **Gemini CLI:** set `GOOGLE_GEMINI_BASE_URL` (no `/v1` or `/v1beta`), `GEMINI_API_KEY` and `GEMINI_MODEL`. Built-in Gemini model names such as its routing classifier fall back to `role:chat` unless mapped under **Settings → Gateway → Gemini model names**.
   - **Google GenAI SDK (`google-genai`):** pass `api_key` and `types.HttpOptions(base_url=...)` with no `/v1` or `/v1beta`.
5. Start Codex, Claude Code or Gemini CLI as usual.

<details>
<summary>Good to know</summary>

- Choose a model that calls tools well. Protocol support does not make a small model a dependable coding agent.
- Claude Code, Gemini CLI and the Google GenAI SDK take the bare gateway origin with no `/v1`; Codex and OpenAI-compatible apps keep `/v1`. The console writes each one correctly.
- A setting the model ignores is named in the `x-eugene-plexus-ignored-settings` response header.
- A Claude Code turn reserves its whole answer allowance (32,000 tokens), so a llama.cpp server with a 64k-token pool runs one Claude Code turn at a time. The others wait; they do not fail.
- Open WebUI, Continue, Cline and other apps have their own buttons under **Set up**.

</details>
