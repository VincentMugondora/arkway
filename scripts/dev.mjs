// Starts the website (Vite, port 8443) and the API (port 4000, restarts on change) together.
// If either stops, the other is stopped too. Run with `npm run dev`.
//
// The two programs are started with Node directly rather than through a shell. On Windows a shell
// wrapper does not pass a stop signal on to the program inside it, which left the API running.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vite = path.join(root, "node_modules", "vite", "bin", "vite.js");
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");

const children = [
  spawn(process.execPath, [vite], { cwd: root, stdio: "inherit" }),
  spawn(process.execPath, [tsx, "watch", "--env-file-if-exists=.env", "server/src/index.ts"], {
    cwd: root,
    stdio: "inherit",
  }),
];

let stopping = false;

function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
  process.exitCode = code;
}

for (const child of children) {
  child.on("exit", (code) => stopAll(code ?? 0));
}

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
