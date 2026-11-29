import { useState, type FormEvent } from 'react';
import { useI18n } from '../i18n/I18n';
import { api, ApiError } from '../lib/api';
import { Breadcrumbs, Button, ErrorBox, FieldError } from './UI';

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

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setFields({});
    try {
      const result = await api<{ message: string }>('/auth/password-reset/request', {
        method: 'POST',
        body: { email },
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
    setFields({});
    if (password !== confirm) {
      setFields({ confirm: tx('Las contraseñas no coinciden.') });
      return;
    }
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
        <h2>{tx('Recupera tu contraseña')}</h2>
        <p>{tx('Ingresa tu correo registrado para recibir un código de 6 dígitos y elegir una nueva contraseña.')}</p>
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
          <form className="form-stack" onSubmit={requestCode}>
            <label className="field">
              {tx('Correo electrónico')}
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={190}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFields((f) => ({ ...f, email: '' }));
                }}
                placeholder="nombre@correo.com"
              />
              <FieldError message={fields.email} />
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
          <form className="form-stack" onSubmit={confirmReset}>
            <label className="field">
              {tx('Código de 6 dígitos')}
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                minLength={6}
                maxLength={6}
                pattern="\d{6}"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setFields((f) => ({ ...f, code: '' }));
                }}
              />
              <FieldError message={fields.code} />
            </label>
            <label className="field">
              {tx('Nueva contraseña')}
              <div className="password-wrap">
                <input
                  id="reset-new-password"
                  name="password"
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={72}
                  value={password}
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
              <FieldError message={fields.password} />
            </label>
            <label className="field">
              {tx('Confirmar nueva contraseña')}
              <input
                name="confirm"
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={confirm}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  setFields((f) => ({ ...f, confirm: '' }));
                }}
              />
              <FieldError message={fields.confirm} />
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
