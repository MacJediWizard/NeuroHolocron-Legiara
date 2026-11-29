// Applies fork/brand.json to the upstream tree. Every upstream file stays upstream's except for
// these rewrites, so a sync can always take upstream's version and re-run this.
//   node fork/brand.mjs               rewrite tracked files in place
//   node fork/brand.mjs --check       exit 1 if a tracked file still needs rewriting
//   node fork/brand.mjs --check DIR   exit 1 if a file under DIR (a build output) shows the upstream name
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const brand = JSON.parse(readFileSync(path.join(root, "fork/brand.json"), "utf8"));
// Upstream's slug is lowercase and its code relies on that (GHCR namespaces, repo identity,
// prompt matching). GitHub slugs are case-insensitive, so the fork's is written lowercase too.
const [OWNER, REPO] = brand.sourceRepo.toLowerCase().split("/");
const NAME = brand.productName;
const name = NAME.toLowerCase();
const UPSTREAM_REPO = /\b(?:rakazobot|elie222)(\\*)\/rakazo\b/gi;

// Upstream's name stays where it is history, credit, or checksummed (migrations, dependency
// patches, and the lockfile are hashed).
const SKIP_FILES = [
  /^fork\//,
  /^\.claude\/CLAUDE\.md$/,
  /^docs\/fork\.md$/,
  /^\.github\/workflows\/fork-[^/]+$/,
  /(^|\/)CHANGELOG\.md$/,
  /^(LICENSE|NOTICE)$/,
  /(^|\/)migrations\//,
  /(^|\/)pnpm-lock\.yaml$/,
  /\.patch$/,
  /\.(png|jpe?g|gif|webp|ico|icns|woff2?|ttf|otf|mp3|mp4|wav|zip|gz|pdf)$/i,
];
// Lines naming the upstream repo in a workflow guard keep upstream-only steps off this fork.
const SKIP_LINE = /brand:keep|github\.repository/;

const REWRITES = [
  // Upstream copy that is at its length budget (a 72-character picker, a tool-definition byte
  // budget) gets wording that still fits with a longer name.
  [/\bWhat Rakazo is and how to use it:/g, `What ${NAME} is, how to use it:`],
  [/\bwritten against the Rakazo page kit\b/g, "written against the page kit"],
  [/\bunsubscribes from Rakazo's product emails\b/g, "unsubscribes from product emails"],
  // The slug goes first, in any spelling, before the name rule changes its repo half.
  [UPSTREAM_REPO, `${OWNER}$1/${REPO}`],
  // A heuristic that checks a prompt names the repository.
  [/\/rakazo\|elie222\/i/g, `/${REPO}|${OWNER}/i`],
  // Asset names such as Rakazo.icon and header names such as X-Rakazo-Space-Id are identifiers,
  // not copy. An escaped newline directly before the name has no word boundary.
  [/(?:(?<=\\n)|(?<![Xx]-)\b)Rakazo\b(?!\.icon)/g, NAME],
  [/\bcom\.rakazo\.app\b/g, brand.mobileAppId],
  [/\bdev\.rakazo\.desktop\b/g, brand.desktopAppId],
  [/\belie@rakazo\.com\b/g, `hello@${brand.domain}`],
  [/\brakazo\.com\b/g, brand.domain],
  // Test patterns spell the same hosts with escaped dots.
  [/\brakazo(\\+)\.com\b/g, brand.domain.replaceAll(".", "$1.")],
  [/(\bowner"?:\s*["']?)(?:rakazobot|elie222)\b/g, `$1${OWNER}`],
  [/(\brepo"?:\s*["']?)rakazo\b/g, `$1${REPO}`],
  // A clone lands in a folder named after this repository.
  [/^(\s*)cd rakazo$/gm, `$1cd ${REPO}`],
  [/\bInbox Zero( Inc\.)?/g, brand.operatorName],
];

// Tests whose fixtures spell the name in a form the rules above leave alone: lowercase spellings
// compared case-insensitively with a renamed one, the name lowercased by the code under test, and
// text concatenated straight onto the name. A sync whose tests fail on the name lands here.
const LOWERCASE_NAME = [/(?<![@/_\-.A-Za-z])rakazo(?![-_/A-Za-z])/g, name];
const FIXTURES = {
  "apps/desktop/src/main/auth/passkeys.test.ts": [LOWERCASE_NAME],
  "packages/adapters/src/computers/screens/desktop-sandbox-paths.test.ts": [LOWERCASE_NAME],
  "packages/adapters/src/computers/screens/agent-desktop-host-screen.test.ts": [LOWERCASE_NAME],
  "packages/testkit/src/infra/deploy-script.test.ts": [
    [/\bghcr\.io\/example\/rakazo\//g, `ghcr.io/example/${name}/`],
  ],
  "packages/adapters/src/routines/release-watch.test.ts": [
    [/\bowner elie222 repo rakazo\b/g, `owner ${OWNER} repo ${REPO}`],
  ],
  "apps/web/src/pages/model-settings/ModelRoleSettings.test.tsx": [
    [/"ChatRakazo credits"/g, `"Chat${NAME} credits"`],
  ],
  // Compose files download from this repository's raw path.
  "infra/compose/install-images-pull-never.smoke.sh": [
    [/(?<=['"])rakazo(?=\/\S*\/infra\/compose)/g, REPO],
  ],
  // The expected prune filters are sorted; upstream's owner sorts before the example fork's.
  "infra/compose/install-images-image-cleanup.smoke.sh":
    OWNER > "example"
      ? [[/^(expected=")(--force \S+ \S+ )(--force \S+ \S+example\/rakazo-fork )"$/g, '$1$3$2"']]
      : [],
};

const isText = (bytes) => !bytes.subarray(0, 8192).includes(0);

function rebrand(file, source) {
  const rules = [...REWRITES, ...(FIXTURES[file] ?? [])];
  return source
    .split("\n")
    .map((line) =>
      SKIP_LINE.test(line)
        ? line
        : rules.reduce((text, [pattern, value]) => text.replace(pattern, value), line),
    )
    .join("\n");
}

const args = process.argv.slice(2);
const check = args.includes("--check");
const outputDir = args.find((arg) => arg !== "--check");

if (outputDir) {
  const hits = [];
  for (const entry of readdirSync(outputDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const bytes = readFileSync(file);
    if (isText(bytes) && /\bRakazo\b(?!\.icon)/.test(bytes.toString("utf8"))) hits.push(file);
  }
  if (hits.length > 0) {
    console.error(`Upstream name in build output:\n  ${hits.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`No upstream name in ${outputDir}.`);
  process.exit(0);
}

const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
  .split("\0")
  .filter((file) => file && !SKIP_FILES.some((pattern) => pattern.test(file)));
const stale = [];
for (const file of files) {
  const absolute = path.join(root, file);
  let bytes;
  try {
    bytes = readFileSync(absolute);
  } catch {
    continue; // deleted in the working tree
  }
  if (!isText(bytes)) continue;
  const source = bytes.toString("utf8");
  const branded = rebrand(file, source);
  if (branded === source) continue;
  stale.push(file);
  if (!check) writeFileSync(absolute, branded);
}

// A longer name can push lines past the formatter's width, so rewritten files are reformatted.
if (!check && stale.length > 0) {
  execFileSync(
    path.join(root, "node_modules/.bin/biome"),
    ["format", "--write", "--no-errors-on-unmatched", "--files-ignore-unknown=true", ...stale],
    { cwd: root, stdio: "ignore" },
  );
}

if (check && stale.length > 0) {
  console.error(`Upstream brand text in:\n  ${stale.join("\n  ")}\nRun: node fork/brand.mjs`);
  process.exit(1);
}
console.log(
  stale.length === 0
    ? "Brand text is current."
    : `Applied ${brand.productName} to ${stale.length} files.`,
);
