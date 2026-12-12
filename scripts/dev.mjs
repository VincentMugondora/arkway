// Starts the website (Vite, port 8443) and the API (port 4000, restarts on change) together.
// Stopping one stops the other. Run with `npm run dev`.
import { spawn } from "node:child_process";

const children = [
  spawn("vite", [], { stdio: "inherit", shell: true }),
  spawn("tsx", ["watch", "--env-file-if-exists=.env", "server/src/index.ts"], {
    stdio: "inherit",
    shell: true,
  }),
];

let stopping = false;

function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exitCode = code;
}

for (const child of children) {
  child.on("exit", (code) => stopAll(code ?? 0));
}

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
