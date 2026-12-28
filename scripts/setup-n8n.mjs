// Starts n8n and gets it ready for LendLoop: npm run n8n:setup
// For the production Convex deployment: npm run n8n:setup -- --prod
//
// Copies the signing secrets from .env.local to Convex and to n8n credentials,
// then imports and publishes the workflows in n8n/. Safe to run again, and
// needed again after changing a secret or a workflow file. It replaces edits
// made to these workflows in the n8n editor.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mailSettings, prepareWorkflows } from "./n8n-config.mjs";

const SHARED = [
  "N8N_REQUEST_WEBHOOK_URL",
  "N8N_OUTBOUND_SECRET",
  "N8N_INBOUND_SECRET",
];
// The setup talks to n8n directly, even when Convex goes through a tunnel.
const LOCAL_WEBHOOK_URL = "http://127.0.0.1:5678/webhook/lendloop-request";
// In this order, because each one needs those before it to be live already.
const WORKFLOWS = [
  "signed-convex-call",
  "error-alert",
  "request-notification",
  "send-reminder",
  "overdue-reminders",
];

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Values go in through stdin, so they never show up in the process list. */
function run(command, args, input) {
  const result = spawnSync(command, args, { input, encoding: "utf8" });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.error || result.status !== 0) {
    fail(`${command} ${args[0]} failed:\n${result.error?.message ?? output}`);
  }
  return output;
}

const compose = (args, input) =>
  run("docker", ["compose", "--env-file", ".env.local", ...args], input);

/**
 * Runs in a one-off container while the server is stopped, so nothing else
 * holds the database. Secrets only touch a private temp file in there.
 */
const IMPORT_SCRIPT = `
set -e
umask 077
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cat > "$dir/all.json"
for kind in credentials workflow; do
  node -e 'const [, dir, kind] = process.argv;
    const all = JSON.parse(fs.readFileSync(dir + "/all.json", "utf8"));
    fs.writeFileSync(dir + "/part.json", JSON.stringify(all[kind]));' "$dir" "$kind"
  n8n import:$kind --input="$dir/part.json"
done
for id in "$@"; do n8n publish:workflow --id="$id"; done
`;

try {
  process.loadEnvFile(".env.local");
} catch {
  fail("No .env.local found. Copy .env.example to .env.local first.");
}
const missing = [...SHARED, "N8N_ENCRYPTION_KEY"].filter(
  (name) => !process.env[name],
);
if (missing.length > 0) fail(`Set these in .env.local: ${missing.join(", ")}`);
const { N8N_OUTBOUND_SECRET, N8N_INBOUND_SECRET } = process.env;
if (N8N_OUTBOUND_SECRET === N8N_INBOUND_SECRET) {
  fail("Use a different secret for each direction.");
}

const production = process.argv.includes("--prod");
if (production && !process.env.N8N_CONVEX_SITE_URL) {
  fail("Set N8N_CONVEX_SITE_URL in .env.local to use --prod.");
}
// Check every setting before changing anything.
let mail;
let workflow;
try {
  mail = mailSettings(process.env);
  workflow = prepareWorkflows(
    WORKFLOWS.map((name) =>
      JSON.parse(readFileSync(`n8n/${name}.json`, "utf8")),
    ),
    process.env,
  );
} catch (error) {
  fail(error.message);
}

console.log(`Copying settings to ${production ? "production " : ""}Convex...`);
for (const name of SHARED) {
  const target = production ? ["--prod"] : [];
  run("npx", ["convex", "env", "set", ...target, name], process.env[name]);
}

console.log("Importing credentials and workflows into n8n...");
const credentials = [
  {
    id: "lendloopOutbound",
    name: "LendLoop outbound secret (Convex to n8n)",
    type: "crypto",
    data: { hmacSecret: N8N_OUTBOUND_SECRET },
  },
  {
    id: "lendloopInbound0",
    name: "LendLoop inbound secret (n8n to Convex)",
    type: "crypto",
    data: { hmacSecret: N8N_INBOUND_SECRET },
  },
  {
    id: "lendloopMailpit0",
    name: "LendLoop mail",
    type: "smtp",
    data: mail.credential,
  },
];
// A new n8n creates its database and encryption key the first time the server
// starts, and the import needs both.
compose(["up", "-d", "--wait", "n8n"]);
compose(["stop", "n8n"]);
const output = compose(
  [
    ...["run", "--rm", "-T", "--no-deps", "--entrypoint", "sh", "n8n"],
    ...["-c", IMPORT_SCRIPT, "sh", ...workflow.map(({ id }) => id)],
  ],
  JSON.stringify({ credentials, workflow }),
);
// n8n can exit with 0 when an import fails, so check what it printed.
for (const { length } of [credentials, workflow]) {
  if (!output.includes(`Successfully imported ${length} `)) {
    fail(`The import failed:\n${output}`);
  }
}

console.log("Starting n8n...");
compose(["up", "-d", "--wait"]);

// An unsigned call should reach the workflow and be turned away.
let status;
for (let attempt = 0; attempt < 15 && status !== 401; attempt++) {
  if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000));
  status = await fetch(LOCAL_WEBHOOK_URL, { method: "POST", body: "{}" })
    .then((response) => response.status)
    .catch(() => "no answer");
}
if (status !== 401) {
  fail(`The webhook should reject unsigned calls with 401, but gave: ${status}`);
}
const inbox = mail.from ? "sent with Resend" : "http://localhost:8025";
console.log(`Ready. n8n: http://localhost:5678  Mail: ${inbox}`);
