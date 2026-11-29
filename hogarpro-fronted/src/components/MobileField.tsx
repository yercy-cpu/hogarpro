import { useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { FieldError } from './UI';

export const mobilePattern = '[0-9]{9}';
export const isMobileNumber = (value: string) => /^[0-9]{9}$/.test(value);
const digitsOnly = (value: string) => value.replace(/[^0-9]/g, '');

export function editableMobileNumber(stored: string) {
  const digits = digitsOnly(stored);
  if (isMobileNumber(digits)) return digits;
  if (stored.trimStart().startsWith('+51') && digits.length === 11) return digits.slice(2);
  return '';
}

export default function MobileField({ id, value, onChange, error }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const { tx } = useI18n();
  const [pasteError, setPasteError] = useState(false);
  const help = tx('Ingresa exactamente nueve dígitos.');
  return (
    <label className="field">
      {tx('Teléfono')}
      <input
        id={id} name="phone" type="tel" inputMode="numeric" autoComplete="tel-national"
        required pattern={mobilePattern} maxLength={9} placeholder="987654321"
        value={value} aria-describedby={error ? `${id}-help ${id}-error` : `${id}-help`}
        aria-invalid={Boolean(error || pasteError)}
        onChange={event => {
          setPasteError(false);
          onChange(digitsOnly(event.currentTarget.value));
        }}
        onPaste={event => {
          event.preventDefault();
          const input = event.currentTarget;
          const start = input.selectionStart ?? value.length;
          const end = input.selectionEnd ?? start;
          const digits = digitsOnly(event.clipboardData.getData('text'));
          const next = value.slice(0, start) + digits + value.slice(end);
          if (!digits || next.length > 9) {
            setPasteError(true);
            return;
          }
          setPasteError(false);
          onChange(next);
        }}
      />
      <small id={`${id}-help`} className={pasteError ? 'field-error' : undefined} aria-live="polite">
        {pasteError ? tx('Pega un número de hasta nueve dígitos.') : help}
      </small>
      <FieldError id={`${id}-error`} message={error} />
    </label>
  );
}
