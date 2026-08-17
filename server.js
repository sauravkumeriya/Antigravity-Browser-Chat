#!/usr/bin/env node
/**
 * Antigravity Browser Chat — Backend Bridge Server
 * 
 * Enables using Antigravity AI directly in any web browser.
 * Zero external dependencies. Uses Node.js standard libraries.
 */

const http = require("http");
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

const PORT = parseInt(process.env.PORT || "57312", 10);
const BRAIN_DIR = path.join(os.homedir(), ".gemini", "antigravity-ide", "brain");

// ─────────────────────────────────────────────────────────────────────────────
// Antigravity Session & Language Server Auto-Detection
// ─────────────────────────────────────────────────────────────────────────────
let cachedLsCreds = null;
let lastDetectTime = 0;

function getActiveConversationId() {
  if (process.env.ANTIGRAVITY_CONVERSATION_ID) {
    return process.env.ANTIGRAVITY_CONVERSATION_ID;
  }
  try {
    if (!fs.existsSync(BRAIN_DIR)) return null;
    const entries = fs.readdirSync(BRAIN_DIR, { withFileTypes: true })
      .filter(d => d.isDirectory() && d.name.match(/^[a-f0-9-]{36}$/))
      .map(d => {
        const transcript = path.join(BRAIN_DIR, d.name, ".system_generated", "logs", "transcript.jsonl");
        const mtime = fs.existsSync(transcript) ? fs.statSync(transcript).mtimeMs : fs.statSync(path.join(BRAIN_DIR, d.name)).mtimeMs;
        return { name: d.name, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime);

    if (entries.length > 0) return entries[0].name;
  } catch (e) {
    console.warn("[conv] Scan error:", e.message);
  }
  return null;
}

let activeConversationId = getActiveConversationId();

function probeHttpPort(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/`, () => resolve(true));
    req.on("error", () => resolve(false));
    req.setTimeout(800, () => { req.destroy(); resolve(false); });
  });
}

const AGENTAPI_CANDIDATES = [
  path.join(os.homedir(), ".gemini", "antigravity-ide", "bin", "agentapi.bat"),
  path.join(os.homedir(), ".gemini", "antigravity", "bin", "agentapi.bat"),
  "agentapi",
  "agentapi.bat",
];

let cachedAgentApi = null;
function findAgentApi() {
  if (cachedAgentApi) return cachedAgentApi;
  for (const candidate of AGENTAPI_CANDIDATES) {
    try {
      execSync(`"${candidate}" 2>NUL`, { stdio: "pipe", shell: true });
      cachedAgentApi = candidate;
      return candidate;
    } catch (e) {
      if (e.status === 1 && !String(e.message).includes("ENOENT") && !String(e.message).includes("not found")) {
        cachedAgentApi = candidate;
        return candidate;
      }
    }
  }
  return null;
}

async function findWorkingLsCredentials(forceRefresh = false) {
  if (process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN) {
    return {
      address: process.env.ANTIGRAVITY_LS_ADDRESS,
      csrfToken: process.env.ANTIGRAVITY_CSRF_TOKEN,
    };
  }

  const now = Date.now();
  if (!forceRefresh && cachedLsCreds && (now - lastDetectTime < 300000)) {
    return cachedLsCreds;
  }

  try {
    const raw = execSync(
      'wmic process where "name=\'language_server_windows_x64.exe\'" get ProcessId,CommandLine /format:csv',
      { encoding: "utf8", shell: true, timeout: 5000 }
    );

    const lines = raw.split("\n").filter(l => l.includes("language_server_windows_x64.exe"));
    const agentApi = findAgentApi();
    const activeConv = activeConversationId || getActiveConversationId();

    for (const line of lines) {
      const csrfMatch = line.match(/--csrf_token\s+([\w-]+)/);
      const pidMatch = line.match(/^[^,]*,([^,]*),/);
      if (!csrfMatch || !pidMatch) continue;

      const csrfToken = csrfMatch[1];
      const lsPid = pidMatch[1].trim();

      const netstatOut = execSync(`netstat -ano | findstr /C:"${lsPid}" | findstr LISTENING`, {
        encoding: "utf8", shell: true, timeout: 3000
      }).trim();

      const portMatches = [...netstatOut.matchAll(/127\.0\.0\.1:(\d+)/g)];
      const ports = [...new Set(portMatches.map(m => parseInt(m[1])))];

      for (const port of ports) {
        const isHttp = await probeHttpPort(port);
        if (!isHttp) continue;

        if (agentApi && activeConv) {
          try {
            const testOut = execSync(`"${agentApi}" send-message "${activeConv}" "probe"`, {
              encoding: "utf8",
              timeout: 3000,
              env: {
                ...process.env,
                ANTIGRAVITY_LS_ADDRESS: `http://127.0.0.1:${port}`,
                ANTIGRAVITY_CSRF_TOKEN: csrfToken,
              }
            });
            if (testOut.includes("sendMessage") || testOut.includes("recipientId")) {
              const address = `http://127.0.0.1:${port}`;
              cachedLsCreds = { address, csrfToken, pid: lsPid };
              lastDetectTime = now;
              return cachedLsCreds;
            }
          } catch (_) {}
        }
      }
    }
  } catch (e) {
    if (cachedLsCreds) return cachedLsCreds;
  }

  return cachedLsCreds || { address: null, csrfToken: null };
}

// ─────────────────────────────────────────────────────────────────────────────
// Transcript Reading & Response Capture
// ─────────────────────────────────────────────────────────────────────────────
function getConversationTranscriptPath(convId) {
  return path.join(BRAIN_DIR, convId, ".system_generated", "logs", "transcript.jsonl");
}

function parseTranscript(convId) {
  const filePath = getConversationTranscriptPath(convId);
  if (!fs.existsSync(filePath)) return [];
  try {
    const lines = fs.readFileSync(filePath, "utf8").split("\n").filter(Boolean);
    const messages = [];
    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        if (obj.type === "USER_INPUT" && obj.content) {
          let text = obj.content;
          const match = text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/);
          if (match) text = match[1].trim();
          if (!text.startsWith("GODOT_BRIDGE_TEST")) {
            messages.push({ role: "user", text, time: obj.created_at });
          }
        } else if (obj.type === "PLANNER_RESPONSE" && obj.content) {
          messages.push({ role: "assistant", text: obj.content, time: obj.created_at });
        }
      } catch (_) {}
    }
    return messages;
  } catch (e) {
    return [];
  }
}

function listConversations() {
  if (!fs.existsSync(BRAIN_DIR)) return [];
  try {
    const currentActive = activeConversationId || getActiveConversationId();
    const dirs = fs.readdirSync(BRAIN_DIR, { withFileTypes: true })
      .filter(d => d.isDirectory() && d.name.match(/^[a-f0-9-]{36}$/));

    const list = [];
    for (const d of dirs) {
      const convId = d.name;
      const transcript = getConversationTranscriptPath(convId);
      if (!fs.existsSync(transcript)) continue;
      const stat = fs.statSync(transcript);
      const msgs = parseTranscript(convId);
      let title = "Conversation " + convId.slice(0, 8);
      if (msgs.length > 0 && msgs[0].role === "user") {
        title = msgs[0].text.slice(0, 45).replace(/\n/g, " ");
      }
      list.push({
        id: convId,
        title,
        messageCount: msgs.length,
        updatedAt: stat.mtimeMs,
        active: convId === currentActive,
      });
    }
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (e) {
    return [];
  }
}

async function waitForAntigravityResponse(convId, startTime, timeoutMs = 45000, onChunk) {
  const filePath = getConversationTranscriptPath(convId);
  const deadline = Date.now() + timeoutMs;
  let initialCount = 0;
  if (fs.existsSync(filePath)) {
    try { initialCount = fs.readFileSync(filePath, "utf8").split("\n").filter(Boolean).length; } catch (_) {}
  }
  let captured = "";
  while (Date.now() < deadline) {
    if (fs.existsSync(filePath)) {
      try {
        const lines = fs.readFileSync(filePath, "utf8").split("\n").filter(Boolean);
        if (lines.length > initialCount) {
          for (let i = initialCount; i < lines.length; i++) {
            const step = JSON.parse(lines[i]);
            if (step.source === "MODEL" && step.type === "PLANNER_RESPONSE" && step.content) {
              captured = step.content;
              if (onChunk) onChunk(step.content);
            }
          }
          if (captured) return captured;
        }
      } catch (_) {}
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  return captured;
}

// ─────────────────────────────────────────────────────────────────────────────
// Server Utilities & Routes
// ─────────────────────────────────────────────────────────────────────────────
function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", c => (body += c));
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch (e) { reject(new Error("Invalid JSON body")); }
    });
    req.on("error", reject);
  });
}

const PUBLIC_DIR = path.join(__dirname, "public");

function serveStatic(req, res, pathname) {
  let filePath = path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname);
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404 Not Found");
    return;
  }
  const ext = path.extname(filePath);
  const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css",
    ".js": "application/javascript",
    ".json": "application/json",
    ".png": "image/png",
    ".svg": "image/svg+xml",
  };
  res.writeHead(200, { "Content-Type": mimeTypes[ext] || "text/plain" });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (req.method === "OPTIONS") { setCors(res); res.writeHead(204); res.end(); return; }

  try {
    if (req.method === "GET" && url.pathname === "/status") {
      const agentApiCmd = findAgentApi();
      const lsCreds = await findWorkingLsCredentials(false);
      const activeConv = activeConversationId || getActiveConversationId();
      setCors(res);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        running: true,
        agentapi_found: !!agentApiCmd,
        conversation_id: activeConv || null,
        ls_address: lsCreds ? lsCreds.address : null,
        ready: !!(agentApiCmd && activeConv && lsCreds && lsCreds.address),
      }));
    } else if (req.method === "GET" && url.pathname === "/conversations") {
      setCors(res);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(listConversations()));
    } else if (req.method === "GET" && url.pathname.match(/^\/conversations\/([a-f0-9-]+)\/messages$/)) {
      const convId = url.pathname.match(/^\/conversations\/([a-f0-9-]+)\/messages$/)[1];
      setCors(res);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(parseTranscript(convId)));
    } else if (req.method === "POST" && url.pathname === "/conversations/switch") {
      const body = await readBody(req);
      if (body.conversation_id) activeConversationId = body.conversation_id;
      setCors(res);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, conversation_id: activeConversationId }));
    } else if (req.method === "POST" && url.pathname === "/conversations/new") {
      activeConversationId = getActiveConversationId();
      setCors(res);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, conversation_id: activeConversationId }));
    } else if (req.method === "POST" && url.pathname === "/chat") {
      const body = await readBody(req);
      const userMessage = (body.message || "").trim();
      if (!userMessage) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "message is required" }));
        return;
      }

      setCors(res);
      res.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8",
        "Transfer-Encoding": "chunked",
        "X-Content-Type-Options": "nosniff",
      });

      const activeConvId = activeConversationId || getActiveConversationId();
      const agentApiCmd = findAgentApi();
      const lsCreds = await findWorkingLsCredentials(false);

      if (!activeConvId || !agentApiCmd || !lsCreds || !lsCreds.address) {
        res.write("❌ Antigravity IDE is not currently reachable. Please make sure Antigravity IDE is open.\n");
        res.end();
        return;
      }

      const startTime = Date.now();
      try {
        execSync(
          `"${agentApiCmd}" send-message "${activeConvId}" ${JSON.stringify(userMessage)}`,
          {
            cwd: process.cwd(),
            shell: true,
            encoding: "utf8",
            timeout: 30000,
            env: {
              ...process.env,
              ANTIGRAVITY_LS_ADDRESS: lsCreds.address,
              ANTIGRAVITY_CSRF_TOKEN: lsCreds.csrfToken,
            },
          }
        );

        let hasReplied = false;
        await waitForAntigravityResponse(activeConvId, startTime, 40000, (chunk) => {
          hasReplied = true;
          res.write(chunk);
        });

        if (!hasReplied) {
          res.write("✅ Request delivered to Antigravity!");
        }
      } catch (err) {
        res.write(`❌ Error: ${(err.stderr || err.stdout || err.message || "").slice(0, 400)}\n`);
      }
      res.end();
    } else {
      serveStatic(req, res, url.pathname);
    }
  } catch (err) {
    console.error("[server error]", err);
    try { res.writeHead(500, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "Internal server error" })); } catch (_) {}
  }
});

server.listen(PORT, "127.0.0.1", async () => {
  console.log("╔════════════════════════════════════════════════════════╗");
  console.log("║           Antigravity Browser Chat Server              ║");
  console.log(`║           http://127.0.0.1:${PORT}                       ║`);
  console.log("╚════════════════════════════════════════════════════════╝");
  console.log("");
  console.log("Open your browser and start chatting with Antigravity directly!");
  console.log("");
});
