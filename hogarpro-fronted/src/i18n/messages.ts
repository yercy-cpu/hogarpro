import es from './es.json';
import en from './en.json';
import qu from './qu.json';
import type { Language } from './format';
export type Values = Record<string, string | number>;
const dictionaries = { es, en, qu };
let activeLanguage: Language = 'es';
export const getLanguage = () => activeLanguage;
export function setLanguage(language: Language) { activeLanguage = language; }
export function tx(source: string, values: Values = {}, language: Language = activeLanguage): string {
  // Reverse lookup also lets an already-visible error change language without losing form state.
  const key = Object.prototype.hasOwnProperty.call(es.ui,source) ? source : Object.keys(es.ui).find(key => en.ui[key as keyof typeof en.ui] === source || qu.ui[key as keyof typeof qu.ui] === source) || source;
  const dictionary = dictionaries[language].ui as Record<string,string>;
  const template = dictionary[key] ?? source;
  return template.replace(/\{(\w+)\}/g, (_,name) => String(values[name] ?? `{${name}}`));
}
export function categoryName(category?: {slug?:string;name?:string} | null, language: Language = activeLanguage): string {
  if (!category) return '';
  const known = Boolean(category.slug && Object.prototype.hasOwnProperty.call(es.categories, category.slug));
  const rawName = category.name?.trim() || '';
  if (language === 'es' && rawName) return rawName;
  if (known) {
    const defaultEs = es.categories[category.slug as keyof typeof es.categories].name;
    if (rawName && rawName !== defaultEs) return tx(rawName, {}, language);
    return translate(language, `categories.${category.slug}.name`);
  }
  return tx(rawName, {}, language);
}
export function categoryDescription(category?: {slug?:string;description?:string} | null, language: Language = activeLanguage): string {
  if (!category) return '';
  const known = Boolean(category.slug && Object.prototype.hasOwnProperty.call(es.categories, category.slug));
  const rawDesc = category.description?.trim() || '';
  if (language === 'es' && rawDesc) return rawDesc;
  if (known) {
    const defaultEs = es.categories[category.slug as keyof typeof es.categories].description;
    if (rawDesc && rawDesc !== defaultEs) return tx(rawDesc, {}, language);
    return translate(language, `categories.${category.slug}.description`);
  }
  return tx(rawDesc, {}, language);
}
export function validationText(message: string, language: Language = activeLanguage) {
  const local = (source: string) => tx(source,{},language);
  if (/^Too small:.*(?:characters|items)/.test(message)) return local('El texto es demasiado corto.');
  if (/^Too big:.*(?:characters|items)/.test(message)) return local('El texto es demasiado largo.');
  if (/^Too small:/.test(message)) return local('Respeta el mínimo indicado.');
  if (/^Too big:/.test(message)) return local('Respeta el máximo indicado.');
  if (/Invalid email/i.test(message)) return local('Ingresa un correo válido.');
  if (/^Invalid (?:input|option|type|string|format)/.test(message)) return local('Revisa el valor ingresado.');
  return local(message);
}
function lookup(language: Language, key: string): string | undefined {
  const value = key.split('.').reduce<any>((node, part) => node?.[part], dictionaries[language]);
  return typeof value === 'string' ? value : undefined;
}
export function translate(language: Language, key: string, values: Values = {}, stress = false) {
  const text = (lookup(language, key) ?? lookup('es', key) ?? key).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? `{${name}}`));
  return stress ? text + ' ' + '·'.repeat(Math.ceil(text.length * .35)) : text;
}
export function serviceSearchQuery(query: string) {
  const normalized = query.trim().toLocaleLowerCase();
  const category = [en,qu].flatMap(dictionary=>Object.entries(dictionary.categories)).find(([,value]) => value.name.toLocaleLowerCase() === normalized)?.[0];
  const aliases: Record<string,string> = { cleaning:'limpieza', 'electrical work':'electricidad',pichay:'limpieza',kanchay:'electricidad',"k'anchay":'electricidad' };
  const slug = category || aliases[normalized];
  return slug ? es.categories[slug as keyof typeof es.categories].name : query;
}
