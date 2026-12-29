// Applies fork/brand.json to the upstream tree. Every upstream file stays upstream's except for
// these rewrites, so a sync can always take upstream's version and re-run this.
//   node fork/brand.mjs               rewrite tracked files in place
//   node fork/brand.mjs --check       exit 1 if a tracked file still needs rewriting
//   node fork/brand.mjs --release TAG exit 1 unless TAG is the version in brand.json
//   node fork/brand.mjs --check DIR   exit 1 if a file under DIR (a build output) shows the upstream name
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
  // Asset names such as Rakazo.icon and header names such as X-Rakazo-Space-Id or
  // Sec-Rakazo-Native-Device are identifiers, not copy. An escaped newline or a regex \b directly
  // before the name has no word boundary.
  [/(?:(?<=\\[nb])|(?<![Xx]-|Sec-)\b)Rakazo\b(?!\.icon)/g, NAME],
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
  // The default bot carries the brand name, and its export file is named after it.
  "apps/web/e2e/golden.spec.ts": [[/(?<=\/)rakazo(?=-export\\\.json\/)/g, name]],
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

// Behavior that assumes services only upstream runs. Applied to the whole file after the brand
// text; a patch that matches neither spelling means upstream changed the code, and fails the run.
// No hosted server exists for this fork, so a first launch opens setup, without a Cloud choice.
const PATCHES = {
  // These paths were redirects to upstream's payment pages; GENERATED serves this fork's pages.
  "apps/www/vercel.json": [
    [
      /\{\n {6}"source": "\/supporter",(?:[^}]*\},\n {4}\{\n {6}"source": "\/(?:priority-support|managed-hosting)",)+[^}]*\},\n {4}\{\n {6}"source": "\/discord",/,
      '{\n      "source": "/discord",',
    ],
  ],
  // The sign-in page shows this fork's animated logo, still when motion is reduced.
  "apps/web/src/pages/auth/Auth.tsx": [
    [
      'import { BOT_COLOR_LIST, signInProviders } from "@rakazo/contracts";',
      'import { signInProviders } from "@rakazo/contracts";',
    ],
    [
      'import { Button, Field, FieldGroup, FieldLabel, Input, Label, LogoAvatar } from "@rakazo/ui-web";',
      'import { Button, Field, FieldGroup, FieldLabel, Input, Label } from "@rakazo/ui-web";',
    ],
    [
      '<LogoAvatar\n              size={74}\n              avatarValue={BOT_COLOR_LIST.find((color) => color.id === "orange")?.hex}\n              motion={false}\n            />',
      "<BrandLogo />",
    ],
    [
      'from "../../lib/query/user-error";\nimport { PasswordResetUnavailable }',
      'from "../../lib/query/user-error";\nimport { BrandLogo } from "./BrandLogo";\nimport { PasswordResetUnavailable }',
    ],
  ],
  "apps/desktop/package.json": [
    // Packaged apps pull the server images tagged with this version, so it names this fork's tag.
    [/^ {2}"version": "[^"]*",$/m, `  "version": "${brand.version}",`],
  ],
  "apps/desktop/src/main/setup/setup-config.ts": [
    [
      '"setup" };\n  return { kind: "app", url: RAKAZO_CLOUD_URL, source: "cloud" };',
      '"setup" };\n  return { kind: "setup" };',
    ],
    [
      `A first launch opens ${NAME}\n * Cloud; other servers are a choice made from setup later.`,
      "A first launch opens setup.",
    ],
  ],
  "apps/desktop/src/setup-renderer/setup.html": [
    ['<label class="choice" for="mode-cloud">', '<label class="choice" for="mode-cloud" hidden>'],
    ['name="mode" value="cloud" checked />', 'name="mode" value="cloud" />'],
    ['name="mode" value="new" />', 'name="mode" value="new" checked />'],
  ],
  "apps/desktop/src/setup-renderer/setup.js": [
    ['savedCloud ? "cloud" : state.saved.mode', 'savedCloud ? "existing" : state.saved.mode'],
  ],
  "apps/desktop/src/main/setup/setup-config.test.ts": [
    [`opens ${NAME} Cloud on a first launch`, "opens setup on a first launch"],
    [
      'Target({})).toEqual({\n      kind: "app",\n      url: RAKAZO_CLOUD_URL,\n      source: "cloud",\n    });',
      'Target({})).toEqual({ kind: "setup" });',
    ],
    [
      '{ saved: null })).toMatchObject({ source: "cloud" })',
      '{ saved: null })).toEqual({ kind: "setup" })',
    ],
  ],
  "apps/desktop/src/main/setup/setup-store.test.ts": [
    ["it cannot read, and Cloud only on a first launch", "it cannot read and on a first launch"],
    [
      'toMatchObject({\n      source: "cloud",\n    });',
      'toEqual({\n      kind: "setup",\n    });',
    ],
  ],
  "apps/desktop/e2e/setup.spec.ts": [
    [`offers ${NAME} Cloud first, with local`, "offers local"],
    [
      `getByText("${NAME} Cloud", { exact: true })).toBeVisible()`,
      `getByText("${NAME} Cloud", { exact: true })).toBeHidden()`,
    ],
    [
      `  // Cloud is the default: one click opens the hosted app, with nothing to fill in.
  await expect(setup.getByRole("radio", { name: /${NAME} Cloud/ })).toBeChecked();
  await expect(setup.locator("#panel-new")).toBeHidden();
`,
      `  await expect(setup.getByRole("radio", { name: /This computer/ })).toBeChecked();
`,
    ],
    [
      `test("${NAME} Cloud saves the hosted address`,
      `test.skip("${NAME} Cloud saves the hosted address`,
    ],
  ],
};

// Files upstream does not have, built from the templates in fork/www.
const { supporter, prioritySupport } = brand.paymentLinks;
// Files this fork adds to the tree, each from its source under fork/.
const GENERATED = {
  "apps/www/src/pages/[support].astro": "www/pages/[support].astro",
  "apps/www/src/pages/[support].md.ts": "www/pages/[support].md.ts",
  "apps/www/src/support-plans.ts": "www/support-plans.ts",
  "apps/web/src/pages/auth/BrandLogo.tsx": "web/BrandLogo.tsx",
};
const generate = (file) =>
  Object.entries({
    __NAME__: NAME,
    __DOMAIN__: brand.domain,
    __SUPPORTER_URL__: supporter,
    __PRIORITY_SUPPORT_URL__: prioritySupport,
    __OPERATOR__: brand.operatorName,
  }).reduce(
    (text, [token, value]) => text.replaceAll(token, () => value),
    readFileSync(path.join(root, "fork", file), "utf8"),
  );
// Upstream's payment pages would collect this fork's subscriptions, so only these may appear.
const PAYMENT_URL = /\bbuy\.stripe\.com\/[\w/-]*/g;
const ownPayment = [supporter, prioritySupport].filter(Boolean);
for (const url of ownPayment) {
  if (!/^https:\/\/[^\s"'`$\\]+$/.test(url)) throw new Error(`Not a payment link: ${url}`);
}

const isText = (bytes) => !bytes.subarray(0, 8192).includes(0);

function patch(file, source) {
  return (PATCHES[file] ?? []).reduce((text, [find, value]) => {
    const patched = text.replace(find, () => value);
    if (patched.split(value).length !== 2)
      throw new Error(`${file}: upstream changed the code patched by: ${value}`);
    return patched;
  }, source);
}

// Lingui's generated message ID: a hash of the text. A pinned ID must follow its renamed text, or
// builds made before the catalog sync show the raw ID.
const messageId = (message) =>
  createHash("sha256").update(`${message}\u001F`).digest("base64url").slice(0, 6);
const PINNED_MESSAGE = /\bid: "([\w-]{6})", message: "([^"\\]*)"/g;

function renamePinnedIds(before, after) {
  const original = new Map([...before.matchAll(PINNED_MESSAGE)].map(([, id, text]) => [id, text]));
  return after.replace(PINNED_MESSAGE, (match, id, text) =>
    original.get(id) !== text && messageId(original.get(id)) === id
      ? `id: "${messageId(text)}", message: "${text}"`
      : match,
  );
}

function rebrand(file, source) {
  const rules = [...REWRITES, ...(FIXTURES[file] ?? [])];
  const text = source
    .split("\n")
    .map((line) =>
      SKIP_LINE.test(line)
        ? line
        : renamePinnedIds(
            line,
            rules.reduce((text, [pattern, value]) => text.replace(pattern, value), line),
          ),
    )
    .join("\n");
  return patch(file, text);
}

const args = process.argv.slice(2);
if (args[0] === "--release") {
  if (args[1] !== `v${brand.version}`) {
    console.error(`Tag ${args[1]} is not v${brand.version}, the version in fork/brand.json.`);
    process.exit(1);
  }
  process.exit(0);
}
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
const missing = Object.keys(PATCHES).filter((file) => !files.includes(file));
if (missing.length > 0) {
  throw new Error(`Patched files no longer exist upstream: ${missing.join(", ")}`);
}
const stale = [];
for (const [file, source] of Object.entries(GENERATED)) {
  const absolute = path.join(root, file);
  const content = generate(source);
  if (existsSync(absolute) && readFileSync(absolute, "utf8") === content) continue;
  stale.push(file);
  if (!check) writeFileSync(absolute, content);
}
const foreignPayment = [];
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
  const links = branded.match(PAYMENT_URL) ?? [];
  if (links.some((link) => !ownPayment.includes(`https://${link}`))) foreignPayment.push(file);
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

if (foreignPayment.length > 0) {
  console.error(`Payment links not in fork/brand.json:\n  ${foreignPayment.join("\n  ")}`);
  process.exit(1);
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
