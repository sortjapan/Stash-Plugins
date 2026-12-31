// Builds every plugin in ./plugins, zips its dist/ folder and writes a Stash
// plugin index to ./site (index.yml + one zip per plugin).
//
//   node scripts/release.mjs             build + package
//   node scripts/release.mjs --no-build  package existing dist/ folders only
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pluginsDir = path.join(root, "plugins");
const siteDir = path.join(root, "site");
const noBuild = process.argv.includes("--no-build");
const toRoot = process.argv.includes("--root"); // also copy index.yml + zips to the repo root

/* ------------------------------ tiny zip writer ------------------------------ */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** files: [{ name, data: Buffer }] -> zip Buffer (fixed timestamp, so builds are reproducible) */
function makeZip(files) {
  const DOS_TIME = 0, DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01 00:00
  const locals = [], centrals = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const comp = zlib.deflateRawSync(f.data, { level: 9 });
    const crc = crc32(f.data);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6); // UTF-8 names
    lh.writeUInt16LE(8, 8); // deflate
    lh.writeUInt16LE(DOS_TIME, 10);
    lh.writeUInt16LE(DOS_DATE, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(f.data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    lh.writeUInt16LE(0, 28);
    locals.push(lh, name, comp);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(DOS_TIME, 12);
    ch.writeUInt16LE(DOS_DATE, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(f.data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);

    offset += lh.length + name.length + comp.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

/* ---------------------------------- helpers ---------------------------------- */

const field = (yml, key) => {
  const m = yml.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
};

const stamp = () => new Date().toISOString().replace("T", " ").slice(0, 19);

/* ----------------------------------- main ----------------------------------- */

fs.rmSync(siteDir, { recursive: true, force: true });
fs.mkdirSync(siteDir, { recursive: true });

const entries = [];
const dirs = fs.readdirSync(pluginsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(pluginsDir, d.name, "package.json")))
  .map((d) => d.name)
  .sort();

if (!dirs.length) throw new Error("No plugins found in ./plugins");

for (const dir of dirs) {
  const pdir = path.join(pluginsDir, dir);
  if (!noBuild) {
    console.log(`\n== Building ${dir}`);
    if (!fs.existsSync(path.join(pdir, "node_modules"))) execSync("npm install", { cwd: pdir, stdio: "inherit" });
    execSync("npm run build", { cwd: pdir, stdio: "inherit" });
  }

  const dist = path.join(pdir, "dist");
  if (!fs.existsSync(dist)) throw new Error(`${dir}: no dist/ folder - run without --no-build`);
  const names = fs.readdirSync(dist).filter((n) => fs.statSync(path.join(dist, n)).isFile()).sort();
  const ymls = names.filter((n) => n.endsWith(".yml"));
  if (ymls.length !== 1) throw new Error(`${dir}: expected exactly one .yml in dist/, found ${ymls.length}`);

  const id = ymls[0].replace(/\.yml$/, ""); // Stash uses the yml file name as the plugin id
  const yml = fs.readFileSync(path.join(dist, ymls[0]), "utf8");
  const zip = makeZip(names.map((n) => ({ name: n, data: fs.readFileSync(path.join(dist, n)) })));
  fs.writeFileSync(path.join(siteDir, `${id}.zip`), zip);

  entries.push({
    id,
    name: field(yml, "name") || id,
    description: field(yml, "description"),
    version: field(yml, "version") || "0.0.0",
    sha256: crypto.createHash("sha256").update(zip).digest("hex"),
  });
  console.log(`   ${id}.zip  v${entries.at(-1).version}  ${zip.length} bytes`);
}

const date = stamp();
const index = entries.map((e) => [
  `- id: ${e.id}`,
  `  name: ${JSON.stringify(e.name)}`,
  `  metadata:`,
  `    description: ${JSON.stringify(e.description)}`,
  `  version: ${JSON.stringify(e.version)}`,
  `  date: ${date}`,
  `  path: ${e.id}.zip`,
  `  sha256: ${e.sha256}`,
].join("\n")).join("\n") + "\n";

fs.writeFileSync(path.join(siteDir, "index.yml"), index);
console.log(`\nWrote site/index.yml with ${entries.length} plugin(s).`);

if (toRoot) {
  for (const f of fs.readdirSync(siteDir)) fs.copyFileSync(path.join(siteDir, f), path.join(root, f));
  // keep the ready-to-copy folders (one per plugin) in step as well
  for (const dir of dirs) {
    const dist = path.join(pluginsDir, dir, "dist");
    const target = path.join(root, dir);
    fs.rmSync(target, { recursive: true, force: true });
    fs.cpSync(dist, target, { recursive: true });
  }
  console.log("Copied index.yml, zips and plugin folders to the repo root.");
}
