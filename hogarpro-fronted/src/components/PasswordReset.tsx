import { useRef, useState, type FormEvent } from 'react';
import { useI18n } from '../i18n/I18n';
import { api, ApiError } from '../lib/api';
import { Breadcrumbs, Button, ErrorBox, FieldError } from './UI';

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export default function PasswordReset() {
  const { t, tx } = useI18n();
  const [step, setStep] = useState<'request' | 'confirm' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const nextFields: Record<string, string> = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) nextFields.email = tx('Completa este campo.');
    else if (!isEmail(trimmedEmail)) nextFields.email = tx('Ingresa un correo válido.');
    if (Object.keys(nextFields).length) {
      setFields(nextFields);
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    setFields({});
    try {
      const result = await api<{ message: string }>('/auth/password-reset/request', {
        method: 'POST',
        body: { email: trimmedEmail },
        feedback: false,
      });
      setNotice(result.message);
      setStep('confirm');
    } catch (problem) {
      setError((problem as Error).message);
      if (problem instanceof ApiError) setFields(problem.fields);
    } finally {
      setBusy(false);
    }
  }

  async function confirmReset(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const nextFields: Record<string, string> = {};
    if (!/^\d{6}$/.test(code)) nextFields.code = tx('Ingresa el código de 6 dígitos.');
    if (!password) nextFields.password = tx('Completa este campo.');
    else if (password.length < 8 || password.length > 72) nextFields.password = tx('Usa una contraseña de 8 a 72 caracteres.');
    if (!confirm) nextFields.confirm = tx('Completa este campo.');
    else if (password !== confirm) nextFields.confirm = tx('Las contraseñas no coinciden.');
    if (Object.keys(nextFields).length) {
      setFields(nextFields);
      if (nextFields.code) codeRef.current?.focus();
      else if (nextFields.password) passwordRef.current?.focus();
      else confirmRef.current?.focus();
      return;
    }
    setFields({});
    setBusy(true);
    try {
      const result = await api<{ message: string }>('/auth/password-reset/confirm', {
        method: 'POST',
        body: { email, code, password },
      });
      setNotice(result.message);
      setStep('done');
    } catch (problem) {
      setError((problem as Error).message);
      if (problem instanceof ApiError) setFields(problem.fields);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-layout auth-entry">
      <aside className="auth-aside">
        <span className="logo">{tx('HogarPro')}</span>
        <h2>{tx('Acceso seguro a tu cuenta')}</h2>
        <p>{tx('El código temporal tiene validez limitada y te permite restablecer tu clave sin perder tus solicitudes.')}</p>
      </aside>
      <div className="auth-content">
        <Breadcrumbs
          items={[
            { label: t('nav.home'), href: '/' },
            { label: t('nav.login'), href: '/ingresar' },
            { label: tx('Recupera tu contraseña') },
          ]}
        />
        <div className="form-title">
          <h1>{tx(step === 'done' ? 'Contraseña actualizada' : 'Recupera tu contraseña')}</h1>
          <p>{tx('Ingresa tu correo registrado para recibir un código de 6 dígitos y elegir una nueva contraseña.')}</p>
        </div>
        {error && <ErrorBox message={error} />}
        {notice && (
          <p className={`notice ${step === 'done' ? 'success' : 'info'}`} role="status">
            {tx(notice)}
          </p>
        )}

        {step === 'request' && (
          <form className="form-stack" noValidate onSubmit={requestCode}>
            <label className="field">
              {tx('Correo electrónico')}
              <input
                ref={emailRef}
                id="reset-email"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={190}
                value={email}
                aria-invalid={Boolean(fields.email)}
                aria-describedby={fields.email ? 'reset-email-error' : undefined}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFields((f) => ({ ...f, email: '' }));
                }}
                placeholder="nombre@correo.com"
              />
              <FieldError id="reset-email-error" message={fields.email} />
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? tx('Un momento…') : tx('Enviar código')}
            </Button>
            <p className="auth-switch">
              <a href="/ingresar">{tx('Volver a iniciar sesión')}</a>
            </p>
          </form>
        )}

        {step === 'confirm' && (
          <form className="form-stack" noValidate onSubmit={confirmReset}>
            <label className="field">
              {tx('Código de 6 dígitos')}
              <input
                ref={codeRef}
                id="reset-code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                aria-invalid={Boolean(fields.code)}
                aria-describedby={fields.code ? 'reset-code-error' : undefined}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setFields((f) => ({ ...f, code: '' }));
                }}
              />
              <FieldError id="reset-code-error" message={fields.code} />
            </label>
            <label className="field">
              {tx('Nueva contraseña')}
              <div className="password-wrap">
                <input
                  ref={passwordRef}
                  id="reset-new-password"
                  name="password"
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={72}
                  value={password}
                  aria-invalid={Boolean(fields.password)}
                  aria-describedby={fields.password ? 'reset-password-error' : undefined}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFields((f) => ({ ...f, password: '', confirm: '' }));
                  }}
                  placeholder={tx('Al menos 8 caracteres')}
                />
                <button
                  type="button"
                  aria-controls="reset-new-password"
                  aria-label={show ? tx('Ocultar contraseña') : tx('Mostrar contraseña')}
                  onClick={() => setShow(!show)}
                >
                  {show ? tx('Ocultar') : tx('Mostrar')}
                </button>
              </div>
              <FieldError id="reset-password-error" message={fields.password} />
            </label>
            <label className="field">
              {tx('Confirmar nueva contraseña')}
              <input
                ref={confirmRef}
                id="reset-confirm-password"
                name="confirm"
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                maxLength={72}
                value={confirm}
                aria-invalid={Boolean(fields.confirm)}
                aria-describedby={fields.confirm ? 'reset-confirm-error' : undefined}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  setFields((f) => ({ ...f, confirm: '' }));
                }}
              />
              <FieldError id="reset-confirm-error" message={fields.confirm} />
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? tx('Un momento…') : tx('Restablecer contraseña')}
            </Button>
            <Button
              type="button"
              variant="quiet"
              disabled={busy}
              onClick={() => {
                setStep('request');
                setNotice('');
                setError('');
                setFields({});
              }}
            >
              {tx('Solicitar otro código')}
            </Button>
          </form>
        )}

        {step === 'done' && (
          <div className="form-stack">
            <a className="btn btn-primary" href="/ingresar">
              {tx('Volver a iniciar sesión')}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
