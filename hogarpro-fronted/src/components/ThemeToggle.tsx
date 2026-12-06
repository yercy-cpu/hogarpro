import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18n';

export default function ThemeToggle() {
  const {t} = useI18n();
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      let saved: string | null = null;
      try { saved = localStorage.getItem('hogarpro-theme'); } catch {}
      const next = saved === 'dark' || (saved !== 'light' && media.matches);
      document.documentElement.dataset.theme = next ? 'dark' : 'light';
      setDark(next);
    };
    const readPageTheme = () => setDark(document.documentElement.dataset.theme === 'dark');
    sync(); media.addEventListener('change', sync);
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', sync);
    window.addEventListener('hogarpro:theme', readPageTheme);
    return () => { media.removeEventListener('change', sync); window.removeEventListener('storage', sync); window.removeEventListener('pageshow', sync); window.removeEventListener('hogarpro:theme', readPageTheme); };
  }, []);
  function toggle() {
    const next = !dark;
    document.documentElement.dataset.theme = next ? 'dark' : 'light';
    try { localStorage.setItem('hogarpro-theme', next ? 'dark' : 'light'); } catch {}
    window.dispatchEvent(new Event('hogarpro:theme'));
  }
  return <button type="button" className="theme-toggle" onClick={toggle} aria-label={t(dark ? 'common.activateLight' : 'common.activateDark')} title={t(dark ? 'common.activateLight' : 'common.activateDark')}>
    <svg className="theme-sun" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>
    <svg className="theme-moon" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.8 13A9 9 0 0 1 11 3.2 9 9 0 1 0 20.8 13Z"/></svg>
    <span className="theme-label">{t(dark ? 'common.light' : 'common.dark')}</span>
  </button>;
}
