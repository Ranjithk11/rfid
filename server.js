const { createServer } = require("http");
const { parse } = require("url");
const os = require("os");
const next = require("next");
const { WebSocketServer, WebSocket } = require("ws");
const { loadEnvConfig } = require("@next/env");
const { handleApi } = require("./lib/api");
const { getHub } = require("./lib/hub");

loadEnvConfig(process.cwd());

const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = Number(process.env.PORT) || 3000;
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

function lanAddresses() {
  const urls = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === "IPv4" && !entry.internal) urls.push(`http://${entry.address}:${port}`);
    }
  }
  return urls;
}

app.prepare().then(() => {
  const hub = getHub();
  const server = createServer((req, res) => {
    const parsed = parse(req.url || "", true);
    if ((parsed.pathname || "").startsWith("/api/")) {
      handleApi(req, res, parsed);
      return;
    }
    handle(req, res, parsed);
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const pathname = parse(req.url || "", true).pathname;
    if (pathname !== "/ws") return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  wss.on("connection", (ws) => {
    ws.send(JSON.stringify({ type: "snapshot", state: hub.snapshot() }));
    const forward = (message) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    };
    hub.on("event", forward);
    ws.on("close", () => hub.off("event", forward));
  });

  server.listen(port, hostname, () => {
    console.log(`Beauty Box Mini  http://localhost:${port}`);
    for (const url of lanAddresses()) console.log(`On this network     ${url}`);
  });

  const shutdown = async () => {
    await hub.shutdown();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
});
