const http = require("http");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const UUID = "7b3f2a91-5c4d-4e8f-9a1b-2d6e8f0c3a57";
const bin = path.join(__dirname, "nezha-agent");
let agent = null;
let startedAt = null;
let restartCount = 0;

async function ensureAgent() {
  if (fs.existsSync(bin)) return;
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  const res = await fetch(
    `https://github.com/nezhahq/agent/releases/download/v2.5.2/nezha-agent_linux_${arch}.zip`
  );
  if (!res.ok) throw new Error("download " + res.status);
  const AdmZip = require("adm-zip");
  new AdmZip(Buffer.from(await res.arrayBuffer())).extractAllTo(__dirname, true);
  fs.chmodSync(bin, 0o755);
}

async function startAgent() {
  try {
    await ensureAgent();
  } catch (e) {
    console.log("ensure failed:", e.message);
    return setTimeout(startAgent, 10000);
  }
  try { fs.unlinkSync(path.join(__dirname, "config.yml")); } catch {}
  agent = spawn(bin, [], {
    cwd: __dirname,
    env: {
      ...process.env,
      NZ_SERVER: process.env.NZ_SERVER || "fastmeo.eu.org:8008",
      NZ_CLIENT_SECRET: process.env.NZ_CLIENT_SECRET || "",
      NZ_UUID: process.env.NZ_UUID || UUID,
      NZ_TLS: "false",
      NZ_DISABLE_AUTO_UPDATE: "true",
      NZ_REPORT_DELAY: "3",
    },
  });
  startedAt = new Date().toISOString();
  agent.stdout.on("data", (d) => process.stdout.write(d));
  agent.stderr.on("data", (d) => process.stderr.write(d));
  agent.on("exit", (code) => {
    console.log("agent exit", code);
    agent = null;
    restartCount++;
    setTimeout(startAgent, 5000);
  });
}

startAgent();

http
  .createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        service: "nightelf",
        agentRunning: !!agent,
        agentStartedAt: startedAt,
        restartCount,
      })
    );
  })
  .listen(process.env.PORT || 3000, "0.0.0.0");
