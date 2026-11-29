const {readFileSync}=require('node:fs');
const {stripTypeScriptTypes}=require('node:module');
exports.dictionaries = () => Object.fromEntries(['es','en','qu'].map(language=>[language,JSON.parse(readFileSync(`src/i18n/${language}.json`,'utf8'))]));
exports.source = () => stripTypeScriptTypes(readFileSync('src/i18n/messages.ts','utf8').replace(/^import .*;\r?\n/gm,'')).replace(/export /g,'');
