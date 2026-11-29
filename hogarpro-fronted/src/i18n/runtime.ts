import { getLanguage, setLanguage, translate, tx } from './messages';
import type { Language } from './format';

const stress = /(?:^\?|&)i18n-stress=1(?:&|$)/.test(window.location?.search ?? '');

export function localizeStatic(root: ParentNode = document) {
  const language = getLanguage();
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach(element => {
    const text = tx(element.dataset.i18n || '');
    if (element.textContent !== text) element.textContent = text;
  });
  root.querySelectorAll<HTMLElement>('[data-message]').forEach(element => {
    const text = translate(language, element.dataset.message!, {}, stress);
    if (element.textContent !== text) element.textContent = text;
  });
  for (const attribute of ['placeholder','aria-label','title']) {
    root.querySelectorAll<HTMLElement>(`[data-i18n-${attribute}]`).forEach(element => {
      const source = element.getAttribute(`data-i18n-${attribute}`) || '';
      const text = tx(source);
      if (element.getAttribute(attribute) !== text) element.setAttribute(attribute,text);
    });
    root.querySelectorAll<HTMLElement>(`[data-message-${attribute}]`).forEach(element => {
      const key = element.getAttribute(`data-message-${attribute}`)!;
      const text = translate(language, key, {}, stress);
      if (element.getAttribute(attribute) !== text) element.setAttribute(attribute,text);
    });
  }
}
function applyLanguage(language: Language) {
  setLanguage(language); document.documentElement.lang = language === 'qu' ? 'qu-PE' : `${language}-PE`;
  document.title = tx(document.title); localizeStatic();
  // Keep existing native validation messages in the selected interface language.
  document.querySelectorAll<HTMLInputElement>('input,select,textarea').forEach(input => {
    if (input.validity.customError) input.setCustomValidity(tx(input.validationMessage));
  });
}
let saved: Language = 'es';
try { const value=localStorage.getItem('hogarpro-language'); if(value==='en'||value==='qu')saved=value; } catch {}
applyLanguage(saved);
window.addEventListener('hogarpro:language',event=>applyLanguage((event as CustomEvent<Language>).detail));
window.addEventListener('storage',event=>{if(event.key==='hogarpro-language')applyLanguage(event.newValue==='qu'?'qu':event.newValue==='en'?'en':'es');});
new MutationObserver(()=>localizeStatic()).observe(document.body,{subtree:true,childList:true});
document.addEventListener('invalid',event=>{
  const input=event.target as HTMLInputElement;
  input.setCustomValidity('');
  const validity=input.validity;
  const source=validity.valueMissing?'Completa este campo.':validity.typeMismatch?'Ingresa un correo válido.':validity.tooShort?'El texto es demasiado corto.':validity.tooLong?'El texto es demasiado largo.':validity.rangeUnderflow?'Respeta el mínimo indicado.':validity.rangeOverflow?'Respeta el máximo indicado.':'Revisa el valor ingresado.';
  input.setCustomValidity(tx(source,{},getLanguage()));
},true);
document.addEventListener('input',event=>{const input=event.target as HTMLInputElement;if(typeof input.setCustomValidity==='function')input.setCustomValidity('');});
