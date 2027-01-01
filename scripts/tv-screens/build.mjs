// Puts the Game Nights pages, and what draws them for the TV apps, into one program for the hub: .next/tv-screens/worker.mjs.
// Runs after every build (see "postbuild"). `npm run dev` needs it once, by hand: node scripts/tv-screens/build.mjs
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** css as data. What is only for other screens or for a mouse is left out. */
export function sheet(css) {
  const rules = [], frames = {}, decls = (r) => r.nodes.filter((n) => n.type === "decl").map((d) => [d.prop, d.value.replace(/\s+/g, " "), ...(d.important ? [1] : [])]);
  postcss.parse(css).each((n) => {
    if (n.type === "rule") { if (!/::(-webkit|placeholder)|:hover|:active/.test(n.selector)) rules.push([n.selector.replace(/\s+/g, " "), decls(n)]); }
    else if (n.type === "atrule" && n.name === "keyframes") {
      const at = [];
      n.each((r) => { if (r.type === "rule") for (const k of r.selectors) at.push([k === "from" ? 0 : k === "to" ? 1 : parseFloat(k) / 100, decls(r)]); });
      frames[n.params.trim()] = at.sort((a, b) => a[0] - b[0]);
    }
  });
  return { rules, frames };
}

const pages = {
  name: "pages",
  setup(b) {
    b.onLoad({ filter: /\.css$/ }, (a) => ({ contents: `import { addSheet } from "@/lib/tvScreens/css"; addSheet(${JSON.stringify(sheet(fs.readFileSync(a.path, "utf8")))});`, loader: "js", resolveDir: ROOT }));
    // Phones' pages aren't for a TV.
    b.onResolve({ filter: /^(\.\/\w+\/Phone|next\/dynamic)$/ }, () => ({ path: "none", namespace: "none" }));
    b.onLoad({ filter: /./, namespace: "none" }, () => ({ contents: "export default () => null" }));
    // A page that draws by itself, frame by frame, has a second file for the TV apps: Ground.tv.tsx next to Ground.tsx.
    b.onResolve({ filter: /^[.@]/ }, (a) => {
      if (/\.css$/.test(a.path) || a.kind === "entry-point") return;
      const base = a.path.startsWith("@/") ? path.join(ROOT, a.path.slice(2)) : a.path.startsWith(".") ? path.resolve(a.resolveDir, a.path) : null;
      const own = base && [".tv.tsx", ".tv.ts"].map((e) => base + e).find((f) => f !== a.importer && fs.existsSync(f));
      return own ? { path: own } : undefined;
    });
  },
};

export async function bundle(entry, outdir, more = {}) {
  return build({
    absWorkingDir: ROOT, entryPoints: [entry], outdir, bundle: true, splitting: true, format: "esm", platform: "node", target: "node20", outExtension: { ".js": ".mjs" }, entryNames: "worker", chunkNames: "[name]-[hash]",
    jsx: "automatic", tsconfig: "tsconfig.json", external: ["sharp"], define: { "process.env.NODE_ENV": '"production"' }, minifySyntax: true, legalComments: "none", logLevel: "warning", plugins: [pages],
    banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' }, ...more,
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = path.join(ROOT, ".next/tv-screens");
  fs.rmSync(out, { recursive: true, force: true });
  await bundle("lib/tvScreens/worker.ts", out);
  console.log(`TV screens: ${fs.readdirSync(out).length} files in .next/tv-screens`);
}
