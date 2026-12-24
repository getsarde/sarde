/**
 * Lantern stemmer module for sanskrit (sa). Built by lantern-search; do not edit.
 * Exports: stemmer(word), language, stopwords.
 * Stemmer: @orama/stemmers 3.1.18, Apache-2.0. Copyright 2023 OramaSearch Inc.
 * Stop words: @orama/stopwords 3.1.18, Apache-2.0. Copyright 2023 OramaSearch Inc.
 * Licence texts: NOTICE in https://github.com/frostybee/lantern
 */
var r=new class{constructor(){this.suffixes=["a\u1E25","\u0101\u1E25","i\u1E25","\u012B\u1E25","u\u1E25","\u016B\u1E25","am","\u0101m","im","\u012Bm","um","\u016Bm","an","\u0101n","in","\u012Bn","un","\u016Bn","as","\u0101s","is","\u012Bs","us","\u016Bs"]}stem(a){for(let t of this.suffixes)if(a.endsWith(t))return a.slice(0,-t.length);return a}};function s(a){return r.stem(a)}var n=["aha\u1E43","tava","tvayi","svayam","vayam","asm\u0101n","nas","yat","ya\u1E25","ki\u1E43","ka\u1E25","sa\u1E25","ta\u1E25","tasya","tasmai","asya","tat","tad","tatra","katham","yadi","v\u0101","athav\u0101","eva\u1E43","na","api","atha","sama","santu","anta\u1E25","antar","ubhau"];var c="sanskrit";function f(a){try{return s(a)}catch{return a}}export{c as language,f as stemmer,n as stopwords};
