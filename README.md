# 🪐 Antigravity Browser Chat

<div align="center">

![Node.js](https://img.shields.io/badge/Node.js-v18+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20macOS-0078D6?style=for-the-badge&logo=windows&logoColor=white)
![Zero Dependency](https://img.shields.io/badge/Dependencies-Zero%20External-8A2BE2?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)

**Interact with Google DeepMind's Antigravity AI directly in any web browser with live streaming responses, conversation history, and zero configuration.**

[Features](#-key-features) • [Quick Start](#-quick-start) • [How It Works](#-how-it-works) • [API Reference](#-api-endpoints) • [Troubleshooting](#-troubleshooting)

</div>

---

## 📖 Overview

**Antigravity Browser Chat** is a lightweight, zero-dependency bridge application that lets you chat with your local **Antigravity AI** assistant directly from Chrome, Edge, Brave, Safari, Firefox, or any other browser.

It automatically detects your active Antigravity session and Language Server process, streams real-time responses with Markdown code highlighting, and allows browsing through past conversation sessions.

---

## ✨ Key Features

- 🌐 **Universal Browser Support**: Use Antigravity in any web browser without needing to switch windows.
- ⚡ **Zero Configuration**: Automatically discovers your local Antigravity Language Server port and active session ID on startup.
- 📜 **Chat History & Switching**: Browse past conversation sessions in the sidebar and switch context with one click.
- ＋ **New Chat Support**: Start clean conversation sessions instantly.
- 💻 **Live Markdown & Code Highlighting**: Supports GDScript, Python, TypeScript, C++, Rust, JSON, HTML, Bash, and more.
- 🚀 **Zero External Dependencies**: Built entirely on standard Node.js built-in modules (`http`, `child_process`, `fs`, `path`).

---

## 🏗️ Architecture

```
┌──────────────────────────────────────┐
│           Web Browser UI             │
│      (http://localhost:57312)        │
└──────────────────┬───────────────────┘
                   │  HTTP / Event Stream
                   ▼
┌──────────────────────────────────────┐
│           server.js Bridge           │
│   • Auto-detects Language Server     │
│   • Auto-detects Active Session      │
│   • Tails Real-Time Transcript Logs  │
└──────────────────┬───────────────────┘
                   │  Local IPC (`agentapi`)
                   ▼
┌──────────────────────────────────────┐
│        Google Antigravity IDE        │
│   • Language Server Daemon           │
│   • Codeium / CCPA Agent Execution   │
│   • Workspace File System Access     │
└──────────────────────────────────────┘
```

---

## 🚀 Quick Start

### Prerequisites
1. **[Node.js](https://nodejs.org)** (v18 or higher recommended)
2. **Antigravity IDE** installed and running on your machine

### 1. Clone the Repository
```bash
git clone https://github.com/your-username/antigravity-browser-chat.git
cd antigravity-browser-chat
```

### 2. Start the Server
- **Windows (1-Click)**: Double-click `start.bat`
- **Manual / Terminal**:
  ```bash
  node server.js
  ```

### 3. Open in Browser
Visit **[http://localhost:57312](http://localhost:57312)** in your web browser.

---

## ⚙️ Configuration (Optional)

The bridge works out of the box with zero configuration. If you need to customize settings, you can pass environment variables or CLI arguments:

| Variable / Flag | Default | Description |
|---|---|---|
| `PORT` or `--port` | `57312` | Port to run the Web UI and HTTP server on |
| `ANTIGRAVITY_CONVERSATION_ID` | Auto-detected | Force a specific Antigravity conversation session UUID |
| `ANTIGRAVITY_LS_ADDRESS` | Auto-detected | Custom Antigravity Language Server address (e.g., `http://127.0.0.1:55249`) |
| `ANTIGRAVITY_CSRF_TOKEN` | Auto-detected | Custom CSRF token for Language Server authentication |

---

## 📡 API Endpoints

The bridge server exposes clean REST endpoints that can also be used for custom integrations (e.g., Godot plugins, Blender add-ons, Obsidian plugins):

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/status` | Check Antigravity connection state, active session ID, and Language Server address |
| `GET` | `/conversations` | List all historical conversations with titles and message counts |
| `GET` | `/conversations/:id/messages` | Fetch the full message history of a specific conversation |
| `POST` | `/conversations/switch` | Switch the active conversation context (`{"conversation_id": "uuid"}`) |
| `POST` | `/conversations/new` | Start a fresh conversation session |
| `POST` | `/chat` | Send a prompt to Antigravity and stream the response text (`{"message": "..."}`) |

---

## 📂 Project Structure

```
antigravity-browser-chat/
├── server.js              # Core Node.js bridge server & IPC coordinator
├── package.json           # Package metadata
├── start.bat              # One-click Windows batch launcher
├── public/                # Web UI frontend
│   ├── index.html         # Responsive modern chat interface
│   ├── style.css          # Dark glassmorphic styling
│   └── app.js             # Client-side streaming decoder & Markdown renderer
├── ARCHITECTURE.md        # Technical design & IPC specification
├── CONTRIBUTING.md        # Guidelines for contributing
├── LICENSE                # MIT License
└── README.md              # Project documentation
```

---

## ❓ Troubleshooting

<details>
<summary><b>🔴 Server Status says "Waiting for IDE..."</b></summary>
Make sure Antigravity IDE is open on your machine. The bridge automatically connects to the IDE's background language server process.
</details>

<details>
<summary><b>Port 57312 is already in use</b></summary>
You can start the server on a different port:
```bash
node server.js --port 8080
```
Then navigate to `http://localhost:8080`.
</details>

---

## 📄 License

This project is licensed under the **MIT License** - see the [LICENSE](LICENSE) file for details.

---

<div align="center">
Made with ❤️ for the Antigravity developer community.
</div>
