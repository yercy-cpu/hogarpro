import { I18nProvider, LanguageSelector } from '../i18n/I18n';
import AccessibilityToggle from './AccessibilityToggle';
export default function LanguageControl() {
  return <I18nProvider><div className="standalone-language"><LanguageSelector/><AccessibilityToggle/></div></I18nProvider>;
}
