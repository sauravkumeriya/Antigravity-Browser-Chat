# 🏛️ Architecture & Technical Design

This document details how **Antigravity Browser Chat** interacts with Google DeepMind's Antigravity system under the hood.

---

## 1. The Core Problem

Antigravity IDE runs its AI agent and Language Server in isolated local processes. External tools (such as web browsers or external game engines) do not have a built-in HTTP gateway to communicate with the active session.

`antigravity-browser-chat` solves this by acting as a lightweight, zero-dependency proxy bridge between standard HTTP web clients and Antigravity's local IPC mechanisms.

---

## 2. Process Auto-Discovery

Antigravity launches a background Language Server executable (`language_server_windows_x64.exe` on Windows). When started by the IDE, it receives command-line parameters:

```bash
language_server_windows_x64.exe --csrf_token <TOKEN> --extension_server_port <PORT> --app_data_dir antigravity-ide ...
```

`server.js` performs automatic discovery:
1. Scans running processes via system query (`wmic` on Windows).
2. Extracts the `--csrf_token` and the listening network ports for the process.
3. Probes the candidates to find the active HTTP/gRPC endpoint.
4. Caches this information in-memory so subsequent requests take **0ms** discovery time.

---

## 3. Two-Way Message Flow

```
[User in Browser]
       │
       │  1. Submits prompt via POST /chat
       ▼
[server.js Bridge]
       │
       │  2. Calls `agentapi.bat send-message <CONV_ID> <PROMPT>`
       │     with ANTIGRAVITY_LS_ADDRESS and ANTIGRAVITY_CSRF_TOKEN
       ▼
[Antigravity IDE & Agent]
       │
       │  3. Agent processes request, reads workspace, executes tools,
       │     and writes steps to ~/.gemini/antigravity-ide/brain/<CONV_ID>/.system_generated/logs/transcript.jsonl
       ▼
[server.js Bridge (Tailing Worker)]
       │
       │  4. Detects new `PLANNER_RESPONSE` entries in transcript.jsonl
       │     and streams chunks back over HTTP chunked transfer
       ▼
[Web UI Frontend]
       │
       │  5. Marked.js + Highlight.js renders Markdown & syntax highlighted code
```

---

## 4. Conversation Storage & History

Antigravity stores session data under:
```
~/.gemini/antigravity-ide/brain/<UUID>/
├── .system_generated/
│   └── logs/
│       └── transcript.jsonl    # Real-time JSON lines event log
├── task.md                     # Current task plan
└── walkthrough.md              # Completed steps summary
```

The bridge reads `transcript.jsonl` files to:
- Generate human-readable conversation titles from the initial user prompt.
- Reconstruct the full chat history when browsing previous conversations.
- Stream live assistant replies without needing polling loops on the client side.
