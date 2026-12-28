// Smoke tests of the search files in search_assets, run by TestSearchRuntime
// (go test ./internal/plugin/) or directly:
//
//   node --test internal/plugin/testdata/search/runtime.test.mjs
//
// lantern-search.js and stemmers/ are copies of a build of lantern-search
// (https://github.com/frostybee/lantern), which has the tests of the
// tokenizer, the ranking and the snippets in every language. These tests
// check only that the copies load, that they fit together, and that the
// library searches the documents a Sarde build writes.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const assets = new URL("../../search_assets/", import.meta.url);
const lantern = await import(new URL("lantern-search.js", assets));
const glue = readFileSync(new URL("static-search.js", assets), "utf8");
const stemmerFiles = readdirSync(new URL("stemmers/", assets)).filter((name) => name.endsWith(".js"));
const stemmerCodes = stemmerFiles.map((name) => name.slice(0, -3));

// searchFor makes the search of a site as the modal does: pages are
// given as { title, content, headings, ...fields }, where a heading is
// [title, text], and get the URLs /p0/, /p1/ and so on.
async function searchFor(lang, pages, options = {}) {
  const documents = [];
  pages.forEach(({ headings = [], ...page }, i) => {
    const url = `/p${i}/`;
    documents.push({ id: url, url, kind: "page", ...page });
    headings.forEach(([title, content], n) => {
      const id = `${url}#h${n}`;
      documents.push({ id, url: id, title, content, kind: "heading", anchor: `h${n}`, section: page.section, version: page.version });
    });
  });
  const base = lantern.stemmerModule(lang, stemmerCodes);
  const mod = base ? await import(new URL(`stemmers/${base}.js`, assets)) : null;
  return lantern.createSearch({ language: lang, stemmer: mod?.stemmer, stopwords: mod?.stopwords, documents, ...options });
}

const titles = (found) => found.pages.map((p) => p.page.title);

// The modal needs a browser, so it is not loaded here: lantern-search tests it
// in one. These two tests check that the copied files fit together.
test("the modal imports the library from the file next to it, which exports what it uses", () => {
  const ui = readFileSync(new URL("lantern-ui.js", assets), "utf8");
  const imports = [...ui.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)];
  assert.ok(imports.length > 0, "lantern-ui.js imports the library");
  for (const [, names, from] of imports) {
    assert.equal(from, "./lantern-search.js");
    for (const name of names.split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
      assert.equal(typeof lantern[name], "function", `lantern-search.js exports ${name}`);
    }
  }
  assert.match(ui, /lantern-modal/, "it defines the element Search.html uses");
});

test("the loader exports what static-search.js calls, and sets only attributes the modal reads", async () => {
  const loader = await import(new URL("lantern-ui-loader.js", assets));
  // The build writes static-search.js to assets/js/ and the loader to
  // assets/vendor/lantern/ (writeSearchAssets), so the import is relative.
  const imported = /^import \{([^}]*)\} from "\.\.\/vendor\/lantern\/lantern-ui-loader\.js";$/m.exec(glue);
  assert.ok(imported, "static-search.js imports the loader from the folder the build writes");
  const names = imported[1].split(",").map((name) => name.trim());
  assert.deepEqual(names, ["bindSearch", "isMac"]);
  for (const name of names) assert.equal(typeof loader[name], "function", `the loader exports ${name}`);
  assert.match(glue, /assets\/vendor\/lantern\//, "it loads the modal and the stemmers from the same folder");
  const ui = readFileSync(new URL("lantern-ui.js", assets), "utf8");
  for (const name of ["src", "stemmer", "filters", "strings", "options", "storage-key", "query-param"]) {
    assert.ok(glue.includes(name), `static-search.js sets ${name}`);
    assert.ok(ui.includes(name), `lantern-ui.js reads ${name}`);
  }
});

test("a page is found by its keywords, and by the synonyms the plugin sends", async () => {
  const pages = [
    { title: "Deploy", content: "Publish the site to a host.", keywords: ["hosting", "go live"] },
    { title: "Kubernetes", content: "Run the containers of a cluster." },
    { title: "Patterns", content: "Regular expressions match text." },
  ];
  const titles = async (search, query) => (await search.query(query)).pages.map((page) => page.page.title);
  const plain = await searchFor("en", pages);
  assert.deepEqual(await titles(plain, "hosting"), ["Deploy"]);
  assert.deepEqual(await titles(plain, "go live"), ["Deploy"]);
  assert.deepEqual(await titles(plain, "k8s"), []);

  // The table as readSearchSynonyms writes it: groups, and one-way entries.
  const synonyms = [["k8s", "kubernetes"], { word: "regex", also: ["regular expression"] }];
  const search = await searchFor("en", pages, { synonyms });
  assert.deepEqual(await titles(search, "k8s"), ["Kubernetes"]);
  assert.deepEqual(await titles(search, "regex"), ["Patterns"]);
  assert.deepEqual(await titles(search, "regular expression"), ["Patterns"]);
  // static-search.js gives the table to the modal in its options.
  assert.match(glue, /options: config\.synonyms && JSON\.stringify\(\{ synonyms: config\.synonyms \}\)/);
});

// static-search.js runs here on a page of stubs. Its import of the loader is
// pointed at a stub module, which gives what it is called with to the test.
let runs = 0;
async function runGlue({ search, mac = false, modal = true }) {
  const attributes = { lang: "en" };
  const classes = [];
  const element = { getAttribute: (name) => attributes[name] ?? null, setAttribute: (name, value) => (attributes[name] = value) };
  const bound = [];
  globalThis.__sardeGlue = { bindSearch: (options) => bound.push(options), isMac: () => mac };
  globalThis.document = { documentElement: { classList: { add: (name) => classes.push(name) } }, getElementById: () => (modal ? element : null) };
  globalThis.window = { __SARDE__: { basePath: "/docs/", siteId: "site", pluginConfig: search ? { search } : {} } };
  const stub = "data:text/javascript,export const bindSearch = (o) => globalThis.__sardeGlue.bindSearch(o); export const isMac = () => globalThis.__sardeGlue.isMac();";
  // A different module each time: Node keeps a module by its URL.
  const code = glue.replace('"../vendor/lantern/lantern-ui-loader.js"', JSON.stringify(stub)) + `\n// run ${++runs}`;
  assert.notEqual(code.indexOf(stub), -1);
  try {
    await import("data:text/javascript," + encodeURIComponent(code));
  } finally {
    delete globalThis.__sardeGlue;
    delete globalThis.document;
    delete globalThis.window;
  }
  return { bound, attributes, classes };
}

test("static-search.js binds the search once, with the shortcut of the site", async () => {
  const list = await runGlue({ search: { stemmer: "en", shortcut: ["Mod+J", "/"] } });
  assert.equal(list.bound.length, 1);
  assert.deepEqual(list.bound[0].shortcut, ["Mod+J", "/"]);
  assert.equal(list.bound[0].triggers, "[data-search-trigger]");
  assert.equal(typeof list.bound[0].load, "function");
  assert.equal(list.attributes.src, "/docs/search-index.en.json");
  assert.equal(list.attributes.stemmer, "/docs/assets/vendor/lantern/stemmers/en.js");
  assert.deepEqual(list.classes, []);

  const none = await runGlue({ search: { shortcut: false }, mac: true });
  assert.equal(none.bound[0].shortcut, false, "false reaches the loader, which then binds no key");
  assert.deepEqual(none.classes, ["is-mac"]);

  // Without the key, the loader keeps its default: Ctrl+K, or Command+K on a Mac.
  const unset = await runGlue({ search: {} });
  assert.equal("shortcut" in unset.bound[0], false);

  const noModal = await runGlue({ search: { shortcut: "/" }, modal: false });
  assert.equal(noModal.bound.length, 0, "a page without the modal binds nothing");
});

test("the loader reads the shortcuts that static-search.js gives it", async () => {
  const loader = await import(new URL("lantern-ui-loader.js", assets));
  assert.deepEqual(loader.shortcutLabels("Mod+K", false), ["Ctrl", "K"]);
  assert.deepEqual(loader.shortcutLabels("Mod+K", true), ["⌘", "K"]);
  assert.throws(() => loader.shortcutLabels("Cmd+K", false), /is not a shortcut/);
});

test("every stemmer module loads and has a stemmer, a language and stop words", async () => {
  assert.ok(stemmerFiles.length >= 37, `${stemmerFiles.length} stemmer modules`);
  for (const name of stemmerFiles) {
    const mod = await import(new URL(`stemmers/${name}`, assets));
    assert.equal(typeof mod.stemmer, "function", `${name}: stemmer`);
    assert.equal(typeof mod.language, "string", `${name}: language`);
    assert.ok(Array.isArray(mod.stopwords), `${name}: stopwords`);
    assert.equal(typeof mod.stemmer("a"), "string", `${name}: stems a word`);
  }
});

test("a stemmer module is named only for a language that has one", () => {
  assert.equal(lantern.stemmerModule("en", stemmerCodes), "en");
  assert.equal(lantern.stemmerModule("pt-BR", stemmerCodes), "pt");
  assert.equal(lantern.stemmerModule("nb", stemmerCodes), "no");
  assert.equal(lantern.stemmerModule("sk", stemmerCodes), "");
  assert.equal(lantern.stemmerModule("tlh", stemmerCodes), "");
});

test("a query gives one group per page, with the sections that match", async () => {
  const search = await searchFor("en", [
    { title: "Deploy", content: "Publish the site to a host.", headings: [["GitHub Pages", "Deploying with a workflow."], ["Netlify", "Connect the repository."]] },
    { title: "Sidebar", content: "The sidebar lists the pages.", headings: [["Order", "Set the order of the sidebar entries."]] },
  ]);
  const found = await search.query("deploying", { filters: { version: "", section: "" } });
  assert.equal(found.total, 1);
  const [group] = found.pages;
  assert.equal(group.url, "/p0/");
  assert.equal(group.page.title, "Deploy");
  assert.equal(group.fuzzy, false);
  assert.deepEqual(group.sections.map((s) => s.document.title), ["GitHub Pages"]);
  assert.equal(group.sections[0].document.url, "/p0/#h0");

  // A typo is found when nothing else is, and the group says so.
  const typo = await search.query("sidebra", { filters: {} });
  assert.deepEqual(titles(typo), ["Sidebar"]);
  assert.equal(typo.pages[0].fuzzy, true);
  assert.equal(typo.corrected, "sidebar");

  assert.deepEqual((await search.query("zebra")).pages, []);
});

test("a phrase between quotation marks is found as it is written", async () => {
  const search = await searchFor("en", [
    { title: "Phrase", content: "Turn on strict mode." },
    { title: "Apart", content: "The mode is strict." },
  ]);
  assert.deepEqual(titles(await search.query('"strict mode"')), ["Phrase"]);
  assert.deepEqual((await search.query('"strict modes"')).pages, []);
});

// The modal puts the query in the links of the results, quotation marks included.
test("the search highlighter reads the quoted phrases of a query", () => {
  const file = new URL("../../clientplugins/assets/search_highlighter/search_highlighter.js", import.meta.url);
  const page = vm.createContext({ window: { location: { search: "" } }, URLSearchParams });
  vm.runInContext(readFileSync(file, "utf8"), page);
  const marked = (query, text) => {
    const patterns = page.queryPatterns(query);
    return patterns.length ? text.match(new RegExp(patterns.join("|"), "giu")) ?? [] : [];
  };
  assert.deepEqual(marked('"strict mode"', "Strict mode, a mode, strict-mode, strict modes"), ["Strict mode", "strict-mode"]);
  assert.deepEqual(marked('"strict mode" use', "Use strict mode"), ["Use", "strict mode"]);
  assert.deepEqual(marked("\u201estrict mode\u201c", "strict mode"), ["strict mode"]);
  assert.deepEqual(marked('"strict mo', "strict mo"), ["strict mo"]);
  assert.deepEqual(marked("strict mode", "a strict modes"), ["strict", "mode"]);
  assert.deepEqual(marked("a (b", "a (b"), ["(b"]);
  assert.deepEqual(marked('"" x', "x"), []);
});

test("the version and section filters limit a search, and an empty one does not", async () => {
  const search = await searchFor("en", [
    { title: "Install guide", content: "How to install.", section: "docs", version: "v1", headings: [["Requirements", "What to install first."]] },
    { title: "Install notes", content: "How to install.", section: "docs", version: "v2" },
    { title: "Install post", content: "How to install.", section: "blog" },
  ]);
  const run = async (filters) => titles(await search.query("install", { filters })).sort();
  assert.deepEqual(await run({ version: "", section: "" }), ["Install guide", "Install notes", "Install post"]);
  assert.deepEqual(await run({ version: "", section: "docs" }), ["Install guide", "Install notes"]);
  assert.deepEqual(await run({ version: "v1", section: "" }), ["Install guide"]);
  assert.deepEqual(await run({ version: "v2", section: "blog" }), []);
});

test("a page with a weight below 1 comes after the pages it would lead", async () => {
  const pages = (weight) => [
    { title: "Changelog", content: "Added: how to add a page to the site.", ...(weight && { weight }) },
    { title: "Guide", content: "To add a page, write a Markdown file." },
  ];
  const plain = await searchFor("en", pages());
  assert.deepEqual(titles(await plain.query("how to add a page")), ["Changelog", "Guide"]);
  const weighted = await searchFor("en", pages(0.5));
  assert.deepEqual(titles(await weighted.query("how to add a page")), ["Guide", "Changelog"]);
});

test("highlights and snippets are offsets into the text", async () => {
  const search = await searchFor("en", [{ title: "Types", content: "x" }]);
  const filler = "Nothing to see in this sentence at all. ".repeat(6);
  const text = `The result of this script is printed. ${filler}Each value has a type.`;
  const spans = search.highlight(text, "result type");
  assert.deepEqual(spans.map((s) => text.slice(s.start, s.end)), ["result", "type"]);
  assert.equal(spans.all, 3);
  assert.ok(spans.every((s) => s.mask > 0));

  const windows = lantern.snippetWindows(spans, text.length, 120);
  assert.equal(windows.length, 2);
  assert.match(text.slice(windows[0].start, windows[0].end), /result/);
  assert.match(text.slice(windows[1].start, windows[1].end), /type/);

  assert.equal(lantern.spanWords(spans, 0, 100, 0).score, 1);
  assert.deepEqual(Array.from(search.highlight(text, "zebra")), []);
});

test("a language without a stemmer module is searched as written, accents optional", async () => {
  const search = await searchFor("sk", [{ title: "Inštalácia", content: "Ako nainštalovať." }, { title: "Úvod", content: "Vitajte." }]);
  assert.deepEqual(titles(await search.query("instalacia")), ["Inštalácia"]);
});
