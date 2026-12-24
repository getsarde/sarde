// Tests of the search runtime's tokenizer and ranking, run by
// TestSearchRuntime (go test ./internal/plugin/) or directly:
//
//   node --test internal/plugin/testdata/search/runtime.test.mjs
//
// They load the ranking block of static-search.js, the part with no DOM, and
// the vendored Orama and stemmer modules, as a built site does.
//
// The ranking code searches through an engine (createOramaEngine in
// static-search.js). To run the same tests on another engine under trial:
//
//   SEARCH_ENGINE=minisearch node --test internal/plugin/testdata/search/runtime.test.mjs
//
// which needs the files of testdata/search/trial/.
//
// To run them with stemmer modules from another folder, such as a build of
// Lantern's (packages/lantern-search/dist/stemmers), before they are vendored:
//
//   SEARCH_STEMMERS=<folder> node --test internal/plugin/testdata/search/runtime.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const assets = new URL("../../search_assets/", import.meta.url);
const source = readFileSync(new URL("static-search.js", assets), "utf8");
const from = source.indexOf("// --- ranking:");
const to = source.indexOf("// --- end ranking ---");
assert.ok(from > 0 && to > from, "ranking block not found in static-search.js");
const runtime = new Function(
  `${source.slice(from, to)}\nreturn { FIELD_BOOST, SEARCH_FIELDS, bestWindow, createOramaEngine, createTokenizer, foldAccents, matchSpans, searchPages, snippetWindows, stemmerModule, swapVariants };`,
)();

// engineFor indexes docs with the engine under test and resolves to it.
const engineName = process.env.SEARCH_ENGINE || "orama";
let engineFor;
if (engineName === "orama") {
  const orama = await import(new URL("orama.esm.js", assets));
  engineFor = (tokenizer, docs) => runtime.createOramaEngine(orama, tokenizer, docs);
} else if (engineName === "minisearch") {
  const { default: MiniSearch } = await import(new URL("trial/minisearch.js", import.meta.url));
  const { createMiniSearchEngine } = await import(new URL("trial/minisearch-engine.mjs", import.meta.url));
  engineFor = (tokenizer, docs) => createMiniSearchEngine(MiniSearch, tokenizer, docs, { fields: runtime.SEARCH_FIELDS, boost: runtime.FIELD_BOOST });
} else {
  throw new Error(`unknown SEARCH_ENGINE "${engineName}"`);
}

// stemmers is the folder the stemmer modules are loaded from.
const stemmers = process.env.SEARCH_STEMMERS
  ? pathToFileURL(resolve(process.env.SEARCH_STEMMERS) + "/")
  : new URL("stemmers/", assets);

// tokenizerFor makes the tokenizer of a language, as a built site does.
async function tokenizerFor(lang) {
  const base = lang.split("-")[0];
  let language = {};
  try {
    const mod = await import(new URL(`${base}.js`, stemmers));
    language = { stemmer: mod.stemmer, stopwords: mod.stopwords };
  } catch {
    // A language without a stemmer.
  }
  return runtime.createTokenizer(lang, language);
}

// site builds an index of pages given as [title, text, headings?, url?],
// where a heading is its title or [title, text] and the URL is /p0/, /p1/
// and so on when not given. It returns a function that searches
// the index and gives the titles found, best first. The function's groups
// property gives each page found with the titles of the sections listed
// under it, as [title, [section, ...]].
async function site(lang, pages) {
  const tokenizer = await tokenizerFor(lang);
  const index = { pages: {}, headings: [] };
  const docs = [];
  pages.forEach(([title, content, headings = [], address], i) => {
    const url = address || `/p${i}/`;
    index.pages[url] = { id: url, url, title, content, kind: "page" };
    docs.push(index.pages[url]);
    headings.forEach((heading, n) => {
      const [name, text = ""] = [].concat(heading);
      const doc = { id: `${url}#h${n}`, url: `${url}#h${n}`, title: name, content: text, kind: "heading" };
      index.headings.push(doc);
      docs.push(doc);
    });
  });
  const engine = await engineFor(tokenizer, docs);
  const search = async (query) => {
    const groups = await runtime.searchPages(engine, query, index, tokenizer, {});
    return groups.map((g) => g.page.title);
  };
  search.groups = async (query) => {
    const groups = await runtime.searchPages(engine, query, index, tokenizer, {});
    return groups.map((g) => [g.page.title, g.sections.map((s) => s.doc.title)]);
  };
  return search;
}

// marked returns text with the parts that a query highlights in brackets.
function marked(text, query, tokenizer) {
  let out = "", at = 0;
  for (const span of runtime.matchSpans(text, query, tokenizer)) {
    out += `${text.slice(at, span.start)}[${text.slice(span.start, span.end)}]`;
    at = span.end;
  }
  return out + text.slice(at);
}

// finds asserts that each query's first result is the expected title.
async function finds(search, expected) {
  for (const [query, title] of Object.entries(expected)) {
    const titles = await search(query);
    assert.equal(titles[0], title, `query "${query}" gave ${JSON.stringify(titles)}`);
  }
}

test("foldAccents folds Latin letters only", () => {
  assert.equal(runtime.foldAccents("café"), "cafe");
  assert.equal(runtime.foldAccents("straße"), "strasse");
  assert.equal(runtime.foldAccents("łódź"), "lodz");
  assert.equal(runtime.foldAccents("ドキュメント"), "ドキュメント");
  assert.equal(runtime.foldAccents("й"), "й");
});

test("Spanish: accents are optional and word forms match", async () => {
  const search = await site("es", [
    ["Información", "La educación es importante para los niños."],
    ["Despliegue", "Publique su sitio en un servidor."],
  ]);
  await finds(search, {
    informacion: "Información",
    información: "Información",
    informar: "Información",
    educacion: "Información",
    nino: "Información",
  });
});

test("French: accents are optional and word forms match", async () => {
  const search = await site("fr", [
    ["Sécurité générale", "Un événement a été créé à l'université."],
    ["Déploiement", "Déployez votre site. Les chevaux attendent."],
    ["Être ou ne pas être", "Une réflexion sur le théâtre."],
  ]);
  await finds(search, {
    securite: "Sécurité générale",
    sécurité: "Sécurité générale",
    universite: "Sécurité générale",
    evenement: "Sécurité générale",
    déployer: "Déploiement",
    deploiement: "Déploiement",
    cheval: "Déploiement",
    "être ou ne pas être": "Être ou ne pas être",
    "etre ou ne pas etre": "Être ou ne pas être",
  });
});

test("Portuguese: accents are optional", async () => {
  const search = await site("pt", [
    ["Configuração", "As informações do site."],
    ["Outra", "Nada."],
  ]);
  await finds(search, {
    configuracao: "Configuração",
    configuração: "Configuração",
    informacoes: "Configuração",
    configurar: "Configuração",
  });
});

test("Catalan: word forms match and accents are optional", async () => {
  const search = await site("ca", [
    ["Configuració", "Les configuracions del lloc. Cal abdicar."],
    ["Llibres", "Una altra pàgina sobre gorres.", ["Instal·lació"]],
  ]);
  await finds(search, {
    "instal·lació": "Llibres",
    installacio: "Llibres",
    instalacio: "Llibres",
    configuració: "Configuració",
    configuracio: "Configuració",
    configurar: "Configuració",
    abdicat: "Configuració",
    gorra: "Llibres",
    pagina: "Llibres",
  });
});

test("Polish: word forms match and accents are optional", async () => {
  const search = await site("pl", [
    ["Aktualizacja", "Aktualne wersje i książki o kwietniu."],
    ["Łódź", "Miasto w Polsce."],
  ]);
  await finds(search, {
    aktualizacji: "Aktualizacja",
    aktualizację: "Aktualizacja",
    aktualnych: "Aktualizacja",
    książka: "Aktualizacja",
    ksiazki: "Aktualizacja",
    kwietnia: "Aktualizacja",
    lodz: "Łódź",
  });
});

test("German: sharp s, umlauts and words inside compound titles", async () => {
  const search = await site("de", [
    ["Benutzeroberfläche", "Hier finden Sie alle Schaltflächen."],
    ["Größe und Maße", "Die Bilder liegen in der Straße."],
    ["Einstellungen", "Ändern Sie das Thema.", ["Seitenleiste"]],
  ]);
  await finds(search, {
    benutzer: "Benutzeroberfläche",
    oberfläche: "Benutzeroberfläche",
    oberflache: "Benutzeroberfläche",
    grosse: "Größe und Maße",
    strasse: "Größe und Maße",
    leiste: "Einstellungen",
    einstellung: "Einstellungen",
  });
});

test("Slovak: a language without a stemmer still folds accents", async () => {
  const search = await site("sk", [
    ["Príručka", "Návod na použitie."],
    ["Slovenská republika", "Iná stránka."],
  ]);
  await finds(search, { prirucka: "Príručka", príručka: "Príručka", slovenska: "Slovenská republika" });
});

test("Czech: word forms match and accents are optional", async () => {
  const search = await site("cs", [
    ["Instalace", "Stažení balíčku."],
    ["Šablony", "Vzhled každé stránky."],
    ["Česká republika", "Jiný text."],
  ]);
  await finds(search, {
    instalaci: "Instalace",
    šablonu: "Šablony",
    sablona: "Šablony",
    stránku: "Šablony",
    ceska: "Česká republika",
  });
});

test("Ukrainian: word forms match", async () => {
  const search = await site("uk", [
    ["Встановлення", "Завантажте пакет."],
    ["Шаблони", "Вигляд кожної сторінки."],
  ]);
  await finds(search, {
    встановленням: "Встановлення",
    шаблону: "Шаблони",
    сторінку: "Шаблони",
  });
});

test("Bulgarian: a word its stemmer cannot handle does not stop the search", async () => {
  // The Bulgarian stemmer threw on "зелен" and similar words, which failed the whole index.
  const search = await site("bg", [
    ["Зелен чай", "Напитка от листа."],
    ["Документи", "Списък с файлове."],
  ]);
  await finds(search, { зелен: "Зелен чай", документи: "Документи" });
});

test("a stemmer module is requested only for a language that has one", () => {
  const available = ["en", "no", "pt"];
  assert.equal(runtime.stemmerModule("en", available), "en");
  assert.equal(runtime.stemmerModule("pt-BR", available), "pt");
  assert.equal(runtime.stemmerModule("pt_br", available), "pt");
  assert.equal(runtime.stemmerModule("nb", available), "no");
  assert.equal(runtime.stemmerModule("nn-NO", available), "no");
  assert.equal(runtime.stemmerModule("ja", available), "");
  assert.equal(runtime.stemmerModule("cs", []), "");
  // A page built before the list existed: the import is attempted.
  assert.equal(runtime.stemmerModule("ja", undefined), "ja");
});

test("Chinese, Japanese, Korean and Thai words are found", async () => {
  const zh = await site("zh", [
    ["文档指南", "本页介绍如何搜索和测试文档。Astro 很好用。"],
    ["其他页面", "这里没有相关内容。"],
  ]);
  await finds(zh, { 测试: "文档指南", 搜索: "文档指南", 文档: "文档指南", astro: "文档指南" });

  const ja = await site("ja", [
    ["ドキュメント", "このページでは検索とテストについて説明します。"],
    ["別のページ", "関連する内容はありません。"],
  ]);
  await finds(ja, { テスト: "ドキュメント", 検索: "ドキュメント", ドキュメント: "ドキュメント" });

  const ko = await site("ko", [
    ["문서", "이 페이지는 검색 기능을 설명합니다."],
    ["다른 페이지", "관련 내용이 없습니다."],
  ]);
  await finds(ko, { 검색: "문서" });

  const th = await site("th", [
    ["เอกสาร", "หน้านี้อธิบายการค้นหาในเว็บไซต์"],
    ["หน้าอื่น", "ไม่มีเนื้อหาที่เกี่ยวข้อง"],
  ]);
  await finds(th, { ค้นหา: "เอกสาร" });
});

test("English: stems, stop-word queries and names with punctuation", async () => {
  const search = await site("en", [
    ["Deployment", "Publish the site to a host."],
    ["for...of", "Loops over the values of an iterable."],
    ["Configuration", "Edit astro.config.mjs and set max_content_length."],
    ["Sidebar", "The navigation on the left."],
  ]);
  await finds(search, {
    deploy: "Deployment",
    deploying: "Deployment",
    "for of": "for...of",
    config: "Configuration",
    content: "Configuration",
    "max_content_length": "Configuration",
  });
});

test("names in code are found whole and by their words", async () => {
  const search = await site("en", [
    ["Variables", "A variable holds a value. Variables have a name. Declare a variable with var."],
    ["Working with null", "Call var_dump($rating) to print it. The box-shadow property and astro.config.mjs."],
    ["Dumping data", "How to dump a database to a file. Runs on the client side."],
  ]);
  await finds(search, {
    var_dump: "Working with null",
    "client-side": "Dumping data",
    dump: "Dumping data",
    "box-shadow": "Working with null",
    shadow: "Working with null",
    "astro.config.mjs": "Working with null",
    config: "Working with null",
  });
});

test("typos: one wrong letter and two swapped letters, in long words only", async () => {
  const search = await site("en", [
    ["Sidebar", "The navigation on the left."],
    ["Frontmatter", "The fields at the top of a page."],
    ["Go", "A language."],
  ]);
  await finds(search, { sidebra: "Sidebar", sidebat: "Sidebar", fronmatter: "Frontmatter", frontmattre: "Frontmatter" });
  // A short query is not matched with a typo: "ga" is not "Go".
  assert.deepEqual(await search("ga"), []);
  assert.deepEqual(runtime.swapVariants("abc"), []);
  assert.deepEqual(runtime.swapVariants("abcd"), ["bacd", "acbd", "abdc"]);

  const es = await site("es", [
    ["Configuración", "Ajustes del sitio."],
    ["Otra página", "Nada aquí."],
  ]);
  await finds(es, { configuracoin: "Configuración" });
});

// The pages of this test follow a book chapter in which "type" is in many
// sections and "separate type" is said once.
test("several words: only the pages that hold every word, the words together first", async () => {
  const search = await site("en", [
    ["Type juggling and casting", "PHP converts a type when it needs to.", [
      ["Type-checking functions", "Each echo prints two values separated by a comma. Further down, after a long listing of output, comes the type name."],
      ["Strict types", "PHP also converts the type of the values that you pass to a function."],
      ["Type casting", "To convert a value on purpose, write the type you want in parentheses."],
    ]],
    ["Data types overview", "Every value has a type.", [
      ["Repair the types", "This script should store the number of pages as an integer type."],
      ["The types in this section", "This table sums up the five types."],
    ]],
    ["Working with null", "Represent a missing value.", [
      ["Represent a missing value", "PHP uses null to represent a missing value. It is a separate type, and null is the only value of that type."],
      ["Check for null", "Use is_null to test a value of any type."],
    ]],
    ["Variables", "Two variables stay separate after a copy.", [["Copy a value", "The copy is separate."]]],
  ]);
  assert.deepEqual(await search.groups("separate type"), [
    // The words are next to each other; only the section that has both is listed.
    ["Working with null", ["Represent a missing value"]],
    // One section has both words, apart.
    ["Type juggling and casting", ["Type-checking functions"]],
  ]);
  // The order of the words and their forms do not matter.
  assert.deepEqual((await search("types separated"))[0], "Working with null");
  // One word alone still finds every page that has it.
  assert.equal((await search("type")).length, 3);
  assert.equal((await search("separate")).length, 3);
});

test("several words: a page that holds them across its title and sections comes next", async () => {
  const search = await site("en", [
    ["Install", "Get the program on your computer.", [
      ["Windows", "Download the setup file and run it."],
      ["Linux", "Use the package manager."],
    ]],
    ["Troubleshooting", "When something goes wrong.", [
      ["Antivirus", "If the install fails on Windows, turn off the antivirus."],
    ]],
    ["Uninstalling", "Remove the program.", [["Linux", "Use the package manager to remove it."]]],
    ["Windows shortcuts", "Keys that work in every window."],
  ]);
  assert.deepEqual(await search.groups("install windows"), [
    ["Troubleshooting", ["Antivirus"]],
    ["Install", ["Windows"]],
  ]);
});

test("several words: when no page holds them all, the pages with the most words come first", async () => {
  const search = await site("en", [
    ["Install", "Get the program on your computer.", [["Windows", "Download the setup file."]]],
    ["Windows shortcuts", "Keys that work in every window.", [["Keys", "Windows key and more windows keys."], ["More", "Windows again."]]],
    ["Glossary", "Words used in this book."],
  ]);
  assert.deepEqual(await search("install windows zebra"), ["Install", "Windows shortcuts"]);
  assert.deepEqual(await search("zebra install"), ["Install"]);
  // A typo in one of the words: the other word still finds its pages.
  assert.deepEqual(await search("install windosw"), ["Install", "Windows shortcuts"]);
});

test("several words: stop words do not count, and a long query is ranked as before", async () => {
  const search = await site("en", [
    ["Loops", "Repeat a block of code.", [["The for loop", "A for loop counts."]]],
    ["Alpha", "alpha alpha alpha", [["One", "alpha"], ["Two", "alpha"]]],
    ["Everything", "alpha beta gamma delta epsilon zeta"],
  ]);
  // "the" and "for" are stop words: one word is left, and it is searched as before.
  assert.deepEqual(await search("the for loop"), ["Loops"]);
  // Five words: only the page that holds them all.
  assert.deepEqual(await search("alpha beta gamma delta epsilon"), ["Everything"]);
  // Six words: pages with some of the words are listed too.
  assert.deepEqual((await search("alpha beta gamma delta epsilon zeta")).sort(), ["Alpha", "Everything"]);
});

test("results highlight each word of the query", async () => {
  const en = await tokenizerFor("en");
  const cases = [
    ["It is a separate type, and null is the only value of that type.", "separate type", "It is a [separate type], and null is the only value of that [type]."],
    ["Two values separated by a comma: the type name.", "separate type", "Two values [separated] by a comma: the [type] name."],
    ["A typed property and its types.", "type", "A [typed] property and its [types]."],
    ["Stays separate.", "sep", "Stays [separate]."],
    ["The prototype chain.", "type", "The proto[type] chain."],
    // Stop words of the query are not highlighted, unless it has no other word.
    ["Not a function of the loop.", "is not a function", "Not a [function] of the loop."],
    ["Use for of here.", "for of", "Use [for of] here."],
    // A name is highlighted as written, not word by word.
    ["Call var_dump($x), then dump the variable.", "var_dump", "Call [var_dump]($x), then dump the variable."],
    ["Call var_dump($x) to see its type.", "var_dump type", "Call [var_dump]($x) to see its [type]."],
    ["Put declare(strict_types=1); first.", "strict types", "Put declare([strict_types]=1); first."],
    ["Nothing here.", "separate type", "Nothing here."],
  ];
  for (const [text, query, want] of cases) assert.equal(marked(text, query, en), want, `query "${query}"`);

  const fr = await tokenizerFor("fr");
  assert.equal(marked("La sécurité des données.", "securite donnee", fr), "La [sécurité] des [données].");
  const zh = await tokenizerFor("zh");
  assert.equal(marked("静态网站生成器", "网站", zh), "静态[网站]生成器");
  // Without a tokenizer, the query is found as typed.
  assert.equal(marked("One Type, two types.", "type", null), "One [Type], two [type]s.");
});

test("a snippet is taken where the most words of the query are, closest together", async () => {
  const en = await tokenizerFor("en");
  const filler = "Nothing to see in this sentence at all. ".repeat(5);
  const text = `Every value has a type. ${filler}Each echo is separated by a comma, and much later comes a type. ${filler}It is a separate type.`;
  const spans = runtime.matchSpans(text, "separate type", en);
  const win = runtime.bestWindow(spans, 120);
  assert.equal(text.slice(win.start, win.end), "separate type");
  // One word: the first place it is found.
  const first = runtime.bestWindow(runtime.matchSpans(text, "type", en), 120);
  assert.equal(first.start, text.indexOf("type"));
  assert.equal(runtime.bestWindow(runtime.matchSpans(text, "zebra", en), 120), null);
});

test("several words: pages are ordered by how close together the words are", async () => {
  const filler = "Nothing to see in this sentence at all. ".repeat(6);
  const search = await site("en", [
    // Far apart in one section, and many sections that repeat one word.
    ["Types", "About types.", [
      ["Apart", `The result of this script is printed. ${filler}Each value has a type.`],
      ["One", "A type."], ["Two", "A type again."], ["Three", "Another type."],
    ]],
    // Close together: one snippet shows both words.
    ["Operators", "About operators.", [["Division", "10 divided by 4 is not a whole number, so the result is a float type."]]],
    // Next to each other.
    ["Functions", "About functions.", [["Return values", "Declare the result type after the parameters."]]],
    // Across the page: the title has one word and a section the other.
    ["Results", "About output.", [["Kinds", "Each kind is a type."], ["Other", "Nothing."], ["More", "A type."]]],
  ]);
  const groups = await search.groups("result type");
  assert.deepEqual(groups.slice(0, 3), [
    ["Functions", ["Return values"]],
    ["Operators", ["Division"]],
    ["Types", ["Apart"]],
  ]);
  assert.equal(groups.length, 4);
  assert.equal(groups[3][0], "Results");
  assert.deepEqual(groups[3][1].sort(), ["Kinds", "More"]);
});

test("several words: the first sections of a page show the most different words", async () => {
  const search = await site("en", [
    ["Guide", "A long guide.", [
      ["Alpha one", "alpha alpha alpha alpha"],
      ["Alpha two", "alpha alpha alpha"],
      ["Alpha three", "alpha alpha"],
      ["Beta", "beta"],
      ["Gamma", "gamma"],
    ]],
  ]);
  const [[, sections]] = await search.groups("alpha beta gamma");
  assert.deepEqual(sections.slice(0, 3).sort(), ["Alpha one", "Beta", "Gamma"]);
  assert.equal(sections.length, 5);
});

test("a snippet quotes each place when the words of the query are far apart", async () => {
  const en = await tokenizerFor("en");
  const filler = "Nothing to see in this sentence at all. ".repeat(6);
  const text = `The result of this script is printed. ${filler}Each value has a type.`;
  const spans = runtime.matchSpans(text, "result type", en);
  const windows = runtime.snippetWindows(spans, text.length, 120);
  assert.equal(windows.length, 2);
  assert.match(text.slice(windows[0].start, windows[0].end), /result/);
  assert.match(text.slice(windows[1].start, windows[1].end), /type/);
  assert.ok(windows.every((w) => w.end - w.start <= 60));

  // Close enough: one place shows both words.
  const near = "10 divided by 4 is not a whole number, so the result is a float type.";
  assert.equal(runtime.snippetWindows(runtime.matchSpans(near, "result type", en), near.length, 120).length, 1);
  // One word: one place, the first.
  const one = runtime.snippetWindows(runtime.matchSpans(text, "type", en), text.length, 120);
  assert.equal(one.length, 1);
  assert.ok(one[0].start <= text.indexOf("type") && one[0].end >= text.indexOf("type") + 4);
  assert.deepEqual(runtime.snippetWindows(runtime.matchSpans(text, "zebra", en), text.length, 120), []);
});

// "is", "it" and "the" are stop words: the search engine looks for "one"
// alone, and for nothing at all in "it is the".
test("the query as typed comes first, stop words included", async () => {
  const search = await site("en", [
    ["Operators", "One operator after another. One more. Only one. One by one.", [
      ["Arithmetic", "Add one to a number, one at a time."],
      ["Comparison", "Compare one value with another one."],
    ]],
    ["Data types", "Every value has a type.", [
      ["Strings", "Text in quotes."],
      ["Output", "The first three values look identical, and the last one is missing."],
    ]],
    ["Conditions", "Run code when a condition is true.", [["Else", "If it is the weekend, rest."]]],
    ["Loops", "Repeat a block.", [["While", "One loop."]]],
    ["Syntax", "Statements.", [["Tags", "Each one ends with a semicolon."]]],
    ["Null", "Nothing.", [["Check", "Only one check."]]],
  ]);
  const groups = await search.groups("one is");
  assert.deepEqual(groups[0], ["Data types", ["Output"]]);
  // The other pages that say "one" are still listed.
  assert.equal(groups.length, 5);
  // A phrase made only of stop words is looked for in the text.
  assert.deepEqual(await search.groups("it is the"), [["Conditions", ["Else"]]]);
  assert.deepEqual(await search("to be"), []);

  const en = await tokenizerFor("en");
  // The phrase is highlighted whole; "is" and "on" alone are not.
  assert.equal(marked("On Monday the last one is missing. This is one.", "one is", en), "On Monday the last [one is] missing. This is [one].");
  assert.equal(marked("One, is it? Someone is here. One isolated case.", "one is", en), "[One, is] it? Someone is here. [One isolated] case.");
  // The snippet quotes the place that has the phrase, not the first "one".
  const text = `One operator after another. ${"Nothing to see in this sentence at all. ".repeat(5)}The last one is missing.`;
  const [win] = runtime.snippetWindows(runtime.matchSpans(text, "one is", en), text.length, 120);
  assert.match(text.slice(win.start, win.end), /one is missing/);
});

// Pages that do not hold the words searched for: they make a word that is on
// one page rarer than a word that is on two, as on a real site.
const fillers = Array.from({ length: 20 }, (_, i) => [`Filler ${i}`, "Nothing about the subject on this page."]);

test("a whole word counts in any letter case, and in any of its forms", async () => {
  const search = await site("en", [
    ["Garments", "Tailors apply corsets to dresses between fittings."],
    ["Upper", "Browsers apply CORS to requests between origins."],
    ["Lower", "Browsers apply cors to requests between origins."],
    ...fillers,
  ]);
  // "corsets" only begins with the query, and it is on one page where the
  // query is on two, so its page comes first unless the pages with the whole
  // word are boosted. This also checks what createOramaEngine needs from
  // Orama for whole words: without the tokens it passes, or with Orama's
  // test of the text, one of the two pages loses the boost and falls behind
  // "Garments".
  for (const query of ["cors", "CORS", "Cors"]) {
    const found = await search(query);
    assert.deepEqual(found.slice(0, 2).sort(), ["Lower", "Upper"], `query "${query}"`);
    assert.equal(found[2], "Garments", `query "${query}"`);
  }

  const forms = await site("en", [
    ["Patience", "Reading the testament before each release."],
    ["Builds", "Testing the build before each release."],
    ["Checks", "Tested the build before each release."],
    ...fillers,
  ]);
  const tests = await forms("test");
  assert.deepEqual(tests.slice(0, 2).sort(), ["Builds", "Checks"]);
  assert.equal(tests[2], "Patience");

  // A word that begins with an accented letter.
  const fr = await site("fr", [
    ["Rentrée", "Un écolier arrive dans le quartier."],
    ["Quartier", "Une école ouvre dans le quartier."],
    ["Ville", "Cette école ferme dans le quartier."],
    ...fillers,
  ]);
  for (const query of ["école", "ecole", "École"]) {
    const found = await fr(query);
    assert.deepEqual(found.slice(0, 2).sort(), ["Quartier", "Ville"], `query "${query}"`);
    assert.equal(found[2], "Rentrée", `query "${query}"`);
  }
});

test("a page titled with the query comes before the pages filed under it", async () => {
  const guide = ["Cross-Origin Resource Sharing (CORS)", "How CORS relaxes the same-origin policy."];
  const pages = (urls) => [
    [...guide, [], urls[0]],
    ["Reason: CORS request failed", "Why a CORS request fails in the network.", [], urls[1]],
    ["Reason: CORS preflight failed", "Why a CORS preflight request fails.", [], urls[2]],
    ["Guides", "Guides to HTTP: CORS, caching and cookies. CORS comes first.", [], urls[3]],
    ...fillers,
  ];
  // The same pages side by side: a page about one error leads.
  const flat = await site("en", pages(["/cors/", "/cors-request/", "/cors-preflight/", "/guides/"]));
  assert.notEqual((await flat("cors"))[0], guide[0]);
  // Filed under the guide: the guide leads. "Guides" is above all three and
  // names CORS, but it is not titled with it, so it is not moved up.
  const nested = await site("en", pages(["/guides/cors/", "/guides/cors/request/", "/guides/cors/preflight/", "/guides/"]));
  assert.equal((await nested("cors"))[0], guide[0]);
  assert.deepEqual((await nested("cors")).slice(1), (await flat("cors")).filter((title) => title !== guide[0]));
});
