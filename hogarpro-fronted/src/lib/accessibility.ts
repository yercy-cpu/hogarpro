const preferenceKey = 'hogarpro-high-contrast';

export function isHighContrast(): boolean {
  return document.documentElement.dataset.contrast === 'high';
}

export function setHighContrast(enabled: boolean): void {
  document.documentElement.dataset.contrast = enabled ? 'high' : 'normal';
  try { localStorage.setItem(preferenceKey, String(enabled)); } catch { /* The control still works without storage. */ }
  window.dispatchEvent(new Event('hogarpro:contrast'));
}

export function restoreHighContrast(): void {
  let enabled = isHighContrast();
  try { enabled = localStorage.getItem(preferenceKey) === 'true'; } catch {}
  document.documentElement.dataset.contrast = enabled ? 'high' : 'normal';
  window.dispatchEvent(new Event('hogarpro:contrast'));
}

const linkedErrors = new WeakMap<Element,string>();
let errorId = 0;
export function linkFieldErrors(): void {
  document.querySelectorAll<HTMLElement>('label.field').forEach(label => {
    const control=label.querySelector<HTMLInputElement>('input,select,textarea');
    if(!control)return;
    const error=label.querySelector<HTMLElement>('.field-error');
    const previous=linkedErrors.get(control);
    const described=(control.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&id!==previous);
    if(error){
      error.id ||= `hogarpro-field-error-${++errorId}`;
      described.push(error.id);control.setAttribute('aria-invalid','true');linkedErrors.set(control,error.id);
    }else if(previous){control.removeAttribute('aria-invalid');linkedErrors.delete(control);}
    if(described.length)control.setAttribute('aria-describedby',[...new Set(described)].join(' '));
    else if(previous)control.removeAttribute('aria-describedby');
  });
}

// Apply on every route and synchronize other tabs without changing the color theme.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  restoreHighContrast();
  window.addEventListener('storage', event => {
    if (event.key === preferenceKey || event.key === null) restoreHighContrast();
  });
  linkFieldErrors();
  new MutationObserver(linkFieldErrors).observe(document.body,{childList:true,subtree:true});
  document.addEventListener('invalid',event=>{
    const control=event.target as HTMLInputElement;
    control.setAttribute('aria-invalid','true');
  },true);
  document.addEventListener('input',event=>{
    const control=event.target as HTMLInputElement;
    queueMicrotask(()=>{
      if(control.validity?.valid&&!linkedErrors.has(control))control.removeAttribute('aria-invalid');
    });
  });
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    const account=(event.target as HTMLElement).closest<HTMLDetailsElement>('details.nav-user[open]');
    if(account){account.open=false;account.querySelector('summary')?.focus();}
  });
}
