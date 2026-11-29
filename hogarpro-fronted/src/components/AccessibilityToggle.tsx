import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { isHighContrast, setHighContrast } from '../lib/accessibility';

export default function AccessibilityToggle() {
  const {t} = useI18n();
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const sync = () => setEnabled(isHighContrast());
    sync(); window.addEventListener('hogarpro:contrast',sync);
    return () => window.removeEventListener('hogarpro:contrast',sync);
  },[]);
  return <button type="button" className="accessibility-toggle" aria-pressed={enabled}
    aria-label={t('accessibility.highContrast')} title={t('accessibility.highContrast')}
    onClick={() => setHighContrast(!enabled)}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" stroke="none"/>
    </svg>
    <span>{t('accessibility.contrast')}</span>
    {enabled && <span aria-hidden="true">✓</span>}
  </button>;
}
