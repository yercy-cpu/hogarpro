import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { localeFor, type Language } from './format';
import { translate, tx, categoryName, categoryDescription, setLanguage as setRuntimeLanguage, type Values } from './messages';
const Context = createContext({ language:'es' as Language, changeLanguage:(_language:Language) => {}, stress:false, t:(key:string, values?:Values) => translate('es',key,values),tx:(source:string,values?:Values)=>tx(source,values,'es'),categoryName:(category?:{slug?:string;name?:string}|null)=>categoryName(category,'es'),categoryDescription:(category?:{slug?:string;description?:string}|null)=>categoryDescription(category,'es') });
export function I18nProvider({children,initialLanguage='es'}:{children:ReactNode;initialLanguage?:Language}) {
  const [language,setLanguage] = useState<Language>(initialLanguage);
  const [stress,setStress] = useState(false);
  useEffect(() => {
    const sync = () => { let saved; try { saved=localStorage.getItem('hogarpro-language'); } catch {} const next=saved==='qu'?'qu':saved==='en'?'en':'es';setRuntimeLanguage(next);setLanguage(next); };
    sync(); setStress(new URLSearchParams(location.search).get('i18n-stress') === '1');
    window.addEventListener('storage',sync); return () => window.removeEventListener('storage',sync);
  },[]);
  useEffect(() => {
    document.documentElement.lang = localeFor(language);
    window.dispatchEvent(new CustomEvent('hogarpro:language',{detail:language}));
    const skip=document.querySelector<HTMLAnchorElement>('.skip-link'); if(skip)skip.textContent=translate(language,'nav.skip');
  },[language]);
  function changeLanguage(next:Language) { setRuntimeLanguage(next);setLanguage(next); try { localStorage.setItem('hogarpro-language',next); } catch {} }
  return <Context.Provider value={{language,changeLanguage,stress,t:(key,values)=>translate(language,key,values,stress),tx:(source,values)=>tx(source,values,language),categoryName:category=>categoryName(category,language),categoryDescription:category=>categoryDescription(category,language)}}>{children}</Context.Provider>;
}
export const useI18n = () => useContext(Context);
export function LanguageSelector() {
  const {language,changeLanguage,t}=useI18n();
  return <label className="language-selector" title={t('nav.language')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg><span className="sr-only">{t('nav.language')}</span><select aria-label={t('nav.language')} title={`${t('nav.language')}: ${language==='qu'?'Runasimi · Quechua':language==='en'?'English':'Español'}`} value={language} onChange={e=>changeLanguage(e.target.value as Language)}><option value="es" lang="es" title="Español">Español</option><option value="en" lang="en" title="English">English</option><option value="qu" lang="qu" title="Runasimi · Quechua chanka">Quechua</option></select></label>;
}
