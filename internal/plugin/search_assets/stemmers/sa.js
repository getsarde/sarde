/**
 * Vendored for Sarde from jsDelivr (Apache-2.0 licensed).
 * Sources: /npm/@orama/stemmers@3.1.18/dist/sk.js
 *          /npm/@orama/stopwords@3.1.18/dist/sk.js
 * Exports: stemmer(word), language, stopwords.
 */
let s=new class{constructor(){this.suffixes=["aḥ","āḥ","iḥ","īḥ","uḥ","ūḥ","am","ām","im","īm","um","ūm","an","ān","in","īn","un","ūn","as","ās","is","īs","us","ūs"]}stem(s){for(let t of this.suffixes)if(s.endsWith(t))return s.slice(0,-t.length);return s}};export function stemmer(t){return s.stem(t)}export const language="sanskrit";
export const stopwords=["ahaṃ","tava","tvayi","svayam","vayam","asmān","nas","yat","yaḥ","kiṃ","kaḥ","saḥ","taḥ","tasya","tasmai","asya","tat","tad","tatra","katham","yadi","vā","athavā","evaṃ","na","api","atha","sama","santu","antaḥ","antar","ubhau"];