export type Language = 'es' | 'en' | 'qu';
export const localeFor = (language: Language) => language === 'qu' ? 'qu-PE' : language === 'es' ? 'es-PE' : 'en-PE';
// Peru remains the service region in either interface language.
export function formatDate(value: Date | string) {
  const date = typeof value === 'string' ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + 'T12:00:00-05:00' : value) : value;
  return new Intl.DateTimeFormat('es-PE', { day:'2-digit', month:'2-digit', year:'numeric', timeZone:'America/Lima' }).format(date);
}
export function formatTime(value: Date, language: Language) {
  return new Intl.DateTimeFormat(language === 'qu' ? 'es-PE' : localeFor(language), { hour:'2-digit', minute:'2-digit', hour12:language === 'en', timeZone:'America/Lima' }).format(value);
}
export function formatMoney(value: number, language: Language) {
  return new Intl.NumberFormat(language === 'qu' ? 'es-PE' : localeFor(language), { style:'currency', currency:'PEN', currencyDisplay:'symbol', minimumFractionDigits:2 }).format(value);
}
export function formatAppointment(date: string, time: string, language: Language) {
  return `${formatDate(date)} · ${formatTime(new Date(`${date}T${time.slice(0,5)}:00-05:00`), language)}`;
}
