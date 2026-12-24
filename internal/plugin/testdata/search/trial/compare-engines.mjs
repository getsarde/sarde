// Compares search engines behind the engine interface of static-search.js:
// Orama, which Sarde ships, and MiniSearch, under trial.
//
//   node compare-engines.mjs <search-index.json> <queries.json> [--lang=en] [--base=/path] [--verbose]
//
// queries.json is a list of query strings, or the list of sarde-benchmark's
// score/queries.json ({ query, expect, set }); with the latter it also says
// how often an expected page comes first or in the top five. --base is put
// before the expected URLs (a site's base path); without it, the shortest
// page URL of the index is taken, as score.mjs does.
//
// Every engine runs the same tokenizer and the same ranking code. MiniSearch
// is compared with Orama, and each MiniSearch variant with plain MiniSearch,
// by the pages they list, not by their scores, which the two engines
// compute differently.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createMiniSearchEngine } from "./minisearch-engine.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.find((a) => a.startsWith(`--${name}=`)) || `--${name}=${fallback}`).split("=").slice(1).join("=");
const [indexPath, queriesPath] = args.filter((a) => !a.startsWith("--"));
if (!indexPath || !queriesPath) throw new Error("usage: node compare-engines.mjs <search-index.json> <queries.json> [--lang=en] [--base=] [--verbose]");
const lang = flag("lang", "en"), verbose = args.includes("--verbose");

const assets = new URL("../../../search_assets/", import.meta.url);
const source = readFileSync(new URL("static-search.js", assets), "utf8");
const from = source.indexOf("// --- ranking:"), to = source.indexOf("// --- end ranking ---");
const runtime = new Function(
  `${source.slice(from, to)}\nreturn { FIELD_BOOST, SEARCH_FIELDS, createOramaEngine, createTokenizer, consistentStem, searchPages };`,
)();
const orama = await import(new URL("orama.esm.js", assets));
const { default: MiniSearch } = await import(new URL("minisearch.js", import.meta.url));
let language = {};
try {
  const mod = await import(new URL(`stemmers/${lang}.js`, assets));
  language = { stemmer: lang === "en" ? runtime.consistentStem(mod.stemmer) : mod.stemmer, stopwords: mod.stopwords };
} catch {
  // A language without a stemmer.
}

const docs = JSON.parse(readFileSync(indexPath, "utf8"));
const pages = {}, headings = [];
for (const d of docs) (d.kind === "heading" ? headings.push(d) : (pages[d.url] = d));
const index = { pages, headings };
const base = flag("base", Object.keys(pages).reduce((a, b) => (a.length <= b.length ? a : b)).replace(/\/$/, ""));
const queries = JSON.parse(readFileSync(queriesPath, "utf8")).map((q) => (typeof q === "string" ? { query: q } : q));
const config = { fields: runtime.SEARCH_FIELDS, boost: runtime.FIELD_BOOST };

const engines = [
  ["Orama", (tok) => runtime.createOramaEngine(orama, tok, docs)],
  ["MiniSearch", (tok) => createMiniSearchEngine(MiniSearch, tok, docs, config)],
  ["MiniSearch, coverage from hits", (tok) => createMiniSearchEngine(MiniSearch, tok, docs, config, { coverageFromHits: true })],
  ["MiniSearch, prefix on last word", (tok) => createMiniSearchEngine(MiniSearch, tok, docs, config, { lastWordPrefix: true })],
];

const runs = [];
for (const [name, make] of engines) {
  const tokenizer = runtime.createTokenizer(lang, language);
  let t = performance.now();
  const engine = await make(tokenizer);
  const buildMs = performance.now() - t;
  const lists = {}, times = [];
  const sets = {};
  for (const { query, expect, set = "tuned" } of queries) {
    t = performance.now();
    const groups = await runtime.searchPages(engine, query, index, tokenizer, {});
    times.push(performance.now() - t);
    lists[query] = groups.map((g) => g.url);
    if (expect) {
      const wanted = expect.map((e) => base + e).filter((u) => pages[u]);
      if (!wanted.length) continue;
      const rank = groups.findIndex((g) => wanted.includes(g.url)) + 1;
      const s = (sets[set] ||= { n: 0, first: 0, top5: 0, misses: [] });
      s.n++;
      if (rank === 1) s.first++;
      if (rank >= 1 && rank <= 5) s.top5++;
      if (rank !== 1) s.misses.push(`#${rank || "none"} ${query}`);
    }
  }
  times.sort((a, b) => a - b);
  runs.push({ name, buildMs, lists, sets, median: times[times.length >> 1], slowest: times[times.length - 1], total: times.reduce((a, b) => a + b, 0) });
}

const title = (url) => (pages[url] ? pages[url].title : url);
const [reference, plain] = runs;
console.log(`Index: ${Object.keys(pages).length} pages, ${docs.length} documents. Queries: ${queries.length}.\n`);
for (const run of runs) {
  console.log(`${run.name}`);
  console.log(`  index build ${run.buildMs.toFixed(0)} ms; query time median ${run.median.toFixed(1)} ms, slowest ${run.slowest.toFixed(0)} ms, all queries ${run.total.toFixed(0)} ms`);
  for (const [set, s] of Object.entries(run.sets)) {
    console.log(`  ${set}: first ${s.first}/${s.n}, top five ${s.top5}/${s.n}${s.misses.length ? "   (" + s.misses.join(", ") + ")" : ""}`);
  }
  if (run === reference) continue;
  const against = run === plain ? reference : plain;
  let sameFirst = 0, sameTop5 = 0, sameTop5Set = 0, sameAll = 0;
  const differing = [];
  for (const { query } of queries) {
    const a = against.lists[query], b = run.lists[query];
    const a5 = a.slice(0, 5), b5 = b.slice(0, 5);
    if (a[0] === b[0]) sameFirst++; else differing.push(query);
    if (JSON.stringify(a5) === JSON.stringify(b5)) sameTop5++;
    if (JSON.stringify(a5.slice().sort()) === JSON.stringify(b5.slice().sort())) sameTop5Set++;
    if (JSON.stringify(a) === JSON.stringify(b)) sameAll++;
  }
  const n = queries.length;
  console.log(`  against ${against.name}: same first page ${sameFirst}/${n}; same top five in the same order ${sameTop5}/${n}; same top five in any order ${sameTop5Set}/${n}; same full list ${sameAll}/${n}`);
  for (const query of verbose ? differing : differing.slice(0, 12)) {
    console.log(`    "${query}"`);
    console.log(`       ${against.name}: ${against.lists[query].slice(0, 3).map(title).join(" | ") || "(nothing)"}`);
    console.log(`       this one: ${run.lists[query].slice(0, 3).map(title).join(" | ") || "(nothing)"}`);
  }
  if (!verbose && differing.length > 12) console.log(`    ... and ${differing.length - 12} more (--verbose lists them)`);
}
const size = (bytes) => `${(bytes.length / 1000).toFixed(1)} KB, ${(gzipSync(bytes, { level: 9 }).length / 1000).toFixed(1)} KB gzipped`;
console.log(`\nEngine file as vendored: orama.esm.js ${size(readFileSync(new URL("orama.esm.js", assets)))} (minified); minisearch.js ${size(readFileSync(new URL("minisearch.js", import.meta.url)))} (not minified)`);
