// Tests of the search runtime's tokenizer and ranking, run by
// TestSearchRuntime (go test ./internal/plugin/) or directly:
//
//   node --test internal/plugin/testdata/search/runtime.test.mjs
//
// They load the ranking block of static-search.js, the part with no DOM, and
// the vendored Orama and stemmer modules, as a built site does.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const assets = new URL("../../search_assets/", import.meta.url);
const source = readFileSync(new URL("static-search.js", assets), "utf8");
const from = source.indexOf("// --- ranking:");
const to = source.indexOf("// --- end ranking ---");
assert.ok(from > 0 && to > from, "ranking block not found in static-search.js");
const runtime = new Function(
  `${source.slice(from, to)}\nreturn { createTokenizer, consistentStem, foldAccents, searchPages, stemmerModule, swapVariants };`,
)();
const orama = await import(new URL("orama.esm.js", assets));
const schema = new Function(`return ${source.match(/(?:var|let|const) schema = (\{[^}]*\});/)[1]}`)();

// site builds an index of pages given as [title, text, headings?] and
// returns a function that searches it and gives the titles found, best first.
async function site(lang, pages) {
  const base = lang.split("-")[0];
  let language = {};
  try {
    const mod = await import(new URL(`stemmers/${base}.js`, assets));
    language = { stemmer: base === "en" ? runtime.consistentStem(mod.stemmer) : mod.stemmer, stopwords: mod.stopwords };
  } catch {
    // A language without a stemmer.
  }
  const tokenizer = runtime.createTokenizer(lang, language);
  const db = orama.create({ schema, components: { tokenizer: tokenizer.orama } });
  const index = { pages: {}, headings: [] };
  const docs = [];
  pages.forEach(([title, content, headings = []], i) => {
    const url = `/p${i}/`;
    index.pages[url] = { id: url, url, title, content, kind: "page" };
    docs.push(index.pages[url]);
    headings.forEach((heading, n) => {
      const doc = { id: `${url}#h${n}`, url: `${url}#h${n}`, title: heading, kind: "heading" };
      index.headings.push(doc);
      docs.push(doc);
    });
  });
  await orama.insertMultiple(db, docs);
  return async (query) => {
    const groups = await runtime.searchPages(orama, db, query, index, tokenizer, {});
    return groups.map((g) => g.page.title);
  };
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

test("Czech: a language without a stemmer still folds accents", async () => {
  const search = await site("cs", [
    ["Příručka", "Návod k použití."],
    ["Česká republika", "Jiná stránka."],
  ]);
  await finds(search, { prirucka: "Příručka", příručka: "Příručka", ceska: "Česká republika" });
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
