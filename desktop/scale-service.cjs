const { spawn } = require("child_process");
const path = require("path");

let processRef = null;
let outputBuffer = "";
let restartTimer = null;
let stopped = false;
let onEvent = () => {};

function start(handler) {
  onEvent = typeof handler === "function" ? handler : () => {};
  stopped = false;
  launch();
}

function launch() {
  if (stopped || processRef) return;
  const packagedScript = process.resourcesPath ? path.join(process.resourcesPath, "scale-serial.ps1") : "";
  const script = packagedScript && require("fs").existsSync(packagedScript)
    ? packagedScript
    : path.join(__dirname, "scale-serial.ps1");
  processRef = spawn("powershell.exe", [
    "-NoLogo", "-NoProfile", "-NonInteractive",
    "-ExecutionPolicy", "Bypass", "-File", script
  ], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });

  processRef.stdout.setEncoding("utf8");
  processRef.stdout.on("data", (chunk) => {
    outputBuffer += chunk;
    const lines = outputBuffer.split(/\r?\n/);
    outputBuffer = lines.pop() || "";
    for (const line of lines) {
      try {
        const event = JSON.parse(line);
        if (event && ["scan", "port-open", "raw-data", "connected", "data", "port-closed", "port-error", "disconnected"].includes(event.type)) onEvent(event);
      } catch {}
    }
  });
  processRef.on("error", () => scheduleRestart());
  processRef.on("exit", () => scheduleRestart());
}

function scheduleRestart() {
  processRef = null;
  outputBuffer = "";
  if (!stopped && !restartTimer) {
    restartTimer = setTimeout(() => {
      restartTimer = null;
      launch();
    }, 1800);
  }
}

function stop() {
  stopped = true;
  if (restartTimer) clearTimeout(restartTimer);
  restartTimer = null;
  if (processRef) {
    try { processRef.kill(); } catch {}
  }
  processRef = null;
  outputBuffer = "";
}

module.exports = { start, stop };