// The search engine interface of static-search.js (see createOramaEngine
// there), on MiniSearch. For the engine trial; not shipped in built sites.
//
//   createMiniSearchEngine(MiniSearch, tokenizer, docs, { fields, boost }, variant?)
//
// resolves to an engine with the same search(query, { words, whole, typos,
// filters }) as the Orama one. fields and boost are SEARCH_FIELDS and
// FIELD_BOOST of static-search.js, so both engines search and weigh the same
// fields.
//
// variant turns on what only MiniSearch can do, to measure it:
//   lastWordPrefix   a document word that begins with a query word matches
//                    only for the last word of the query, the one that may
//                    still be being typed.
//   coverageFromHits the hits of one word of the query just searched are
//                    taken from that search, which says which query words
//                    each hit matched, and not from a search of their own.
export function createMiniSearchEngine(MiniSearch, tokenizer, docs, config, variant = {}) {
  const byId = new Map(docs.map((doc) => [doc.id, doc]));
  const index = new MiniSearch({
    fields: config.fields,
    idField: "id",
    // tags is a list of strings.
    extractField: (doc, field) => (Array.isArray(doc[field]) ? doc[field].join(" ") : doc[field]),
    // MiniSearch gives no field name when it tokenizes a query.
    tokenize: (text, field) => tokenizer.tokenize(text, field === undefined),
    // The tokens are already in the form they are indexed in.
    processTerm: (term) => term,
  });
  index.addAll(docs);

  const passes = (doc, filters) =>
    !filters || ((!filters.version || doc.version === filters.version) && (!filters.section || doc.section === filters.section));

  // The last search of any query word, for coverageFromHits.
  let last = null;

  function search(query, how = {}) {
    const plain = !how.whole && !how.typos && how.words !== "all";
    if (variant.coverageFromHits && plain && last && last.query !== query && last.filters === how.filters) {
      const tokens = tokenizer.tokenize(query, true);
      if (tokens.length && tokens.every((token) => last.tokens.has(token))) {
        return Promise.resolve(last.hits.filter((hit) => hit.queryTerms.some((term) => tokens.includes(term))));
      }
    }
    const results = index.search(query, {
      boost: config.boost,
      prefix: how.whole ? false : variant.lastWordPrefix ? (term, i, terms) => i === terms.length - 1 : true,
      fuzzy: how.typos ? 1 : false,
      combineWith: how.words === "all" ? "AND" : "OR",
      filter: (result) => passes(byId.get(result.id), how.filters),
    });
    const hits = results.map((result) => ({ document: byId.get(result.id), score: result.score, queryTerms: result.queryTerms }));
    if (plain) last = { query, filters: how.filters, tokens: new Set(tokenizer.tokenize(query, true)), hits };
    return Promise.resolve(hits);
  }

  return Promise.resolve({ name: "minisearch", search });
}
