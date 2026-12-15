const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const releaseDir = path.join(__dirname, "release");
if (!fs.existsSync(releaseDir)) throw new Error("Desktop release folder was not created.");

const executables = fs.readdirSync(releaseDir)
  .filter((name) => /^System-Windows-Portable-(?:ia32|x64)-.*\.exe$/i.test(name))
  .map((name) => path.join(releaseDir, name))
  .sort();

if (executables.length !== 2) {
  throw new Error("Expected exactly two Windows portable builds (ia32 and x64); found " + executables.length + ".");
}

for (const executable of executables) {
  const reportPath = path.join(os.tmpdir(), "rrr-smoke-" + process.pid + "-" + path.basename(executable) + ".json");
  try { fs.rmSync(reportPath, { force: true }); } catch {}

  const result = spawnSync(executable, [], {
    encoding: "utf8",
    timeout: 45000,
    windowsHide: true,
    env: {
      ...process.env,
      RRR_PORTABLE_SMOKE_TEST: "1",
      RRR_PORTABLE_SMOKE_RESULT: reportPath
    }
  });

  if (result.error) throw new Error(path.basename(executable) + " smoke test could not start: " + result.error.message);
  if (result.status !== 0) {
    const detail = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, "utf8") : (result.stderr || "No smoke-test report was written.");
    throw new Error(path.basename(executable) + " smoke test failed with exit code " + result.status + ": " + detail);
  }
  if (!fs.existsSync(reportPath)) throw new Error(path.basename(executable) + " exited without a smoke-test report.");

  const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  if (!report.ok) throw new Error(path.basename(executable) + " did not load the offline UI: " + JSON.stringify(report));
  fs.rmSync(reportPath, { force: true });
  process.stdout.write(path.basename(executable) + ": offline UI smoke test passed.\n");
}
