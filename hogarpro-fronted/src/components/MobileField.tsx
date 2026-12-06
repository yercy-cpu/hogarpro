import { useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { FieldError } from './UI';

export const mobilePattern = '9[0-9]{8}';
export const isMobileNumber = (value: string) => /^9[0-9]{8}$/.test(value);
const digitsOnly = (value: string) => value.replace(/[^0-9]/g, '');

export function editableMobileNumber(stored: string) {
  const digits = digitsOnly(stored);
  if (isMobileNumber(digits)) return digits;
  if (stored.trimStart().startsWith('+51') && digits.length === 11 && isMobileNumber(digits.slice(2))) return digits.slice(2);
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
  const invalidPrefix = value.length > 0 && !value.startsWith('9');
  const help = tx('Ingresa 9 dígitos iniciando con 9 (ej. 987654321).');
  return (
    <label className="field">
      {tx('Teléfono')}
      <input
        id={id} name="phone" type="tel" inputMode="numeric" autoComplete="tel-national"
        required pattern={mobilePattern} maxLength={9} placeholder="987654321"
        value={value} aria-describedby={error ? `${id}-help ${id}-error` : `${id}-help`}
        aria-invalid={Boolean(error || pasteError || invalidPrefix)}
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
          if (!digits || next.length > 9 || !next.startsWith('9')) {
            setPasteError(true);
            return;
          }
          setPasteError(false);
          onChange(next);
        }}
      />
      <small id={`${id}-help`} className={pasteError || invalidPrefix ? 'field-error' : undefined} aria-live="polite">
        {pasteError
          ? tx('Pega un celular peruano de 9 dígitos iniciando con 9.')
          : invalidPrefix
            ? tx('El número de celular debe iniciar con 9.')
            : help}
      </small>
      <FieldError id={`${id}-error`} message={error} />
    </label>
  );
}
