import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useState } from 'react';
import es from '../../i18n/es.json';
import { useI18n } from '../../i18n/I18n';
import { validationText } from '../../i18n/messages';
import { initials } from '../../lib/api';
import StatusIcon from '../StatusIcon';

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <img src={`/assets/${name}.svg`} width={size} height={size} alt="" aria-hidden="true" className="icon" />;
}

export function Button({
  children,
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'outline' | 'quiet' }) {
  return (
    <button {...props} className={`btn btn-${variant} ${className}`}>
      {children}
    </button>
  );
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  const { tx, t } = useI18n();
  const errorKey = Object.entries(es.common).find(
    ([key, value]) => ['network', 'invalid', 'operation'].includes(key) && value === message,
  )?.[0];
  return (
    <div className="notice error" role="alert">
      <StatusIcon status="error" />
      <span>
        <strong>{t('common.errorTitle')}</strong>
        <br />
        {errorKey ? t(`common.${errorKey}`) : tx(message)}
      </span>
      {retry && (
        <Button variant="outline" onClick={retry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
}

export function PartialStateBanner({ onRefresh, loading = false }: { onRefresh: () => void; loading?: boolean }) {
  const { tx } = useI18n();
  return (
    <div className="notice warning partial-banner" role="status" aria-live="polite">
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="status-icon"
      >
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
        <path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      </svg>
      <span>{tx('Información parcialmente actualizada. Mostramos los datos guardados.')}</span>
      <Button type="button" variant="outline" disabled={loading} onClick={onRefresh}>
        {tx('Actualizar')}
      </Button>
    </div>
  );
}

export function Empty({
  title,
  children,
  href,
  label,
  action,
  icon,
}: {
  title: string;
  children: ReactNode;
  href?: string;
  label?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className={`empty card${icon ? ' has-icon' : ''}`}>
      {icon && (
        <span className="empty-symbol" aria-hidden="true">
          {icon}
        </span>
      )}
      <div className="empty-body">
        <h3>{title}</h3>
        <p>{children}</p>
        {action}
        {href && (
          <a className="btn btn-primary" href={href}>
            {label}
          </a>
        )}
      </div>
    </div>
  );
}

export function Skeleton({
  count = 3,
  variant = 'cards',
}: {
  count?: number;
  variant?: 'cards' | 'requests' | 'table' | 'agenda' | 'activity';
}) {
  const { t } = useI18n();
  const label = t('common.loading');
  if (variant === 'activity') {
    return (
      <aside className="home-activity skeleton-activity" role="status" aria-busy="true" aria-label={label}>
        <span className="sr-only">{label}</span>
        <span className="skeleton short" />
        <span className="skeleton" />
        <span className="skeleton short" />
        <span className="skeleton skeleton-btn" />
      </aside>
    );
  }
  if (variant === 'requests') {
    return (
      <div className="request-list" role="status" aria-busy="true" aria-label={label}>
        <span className="sr-only">{label}</span>
        {Array.from({ length: count }, (_, i) => (
          <div className="card skeleton-row" key={i}>
            <span className="skeleton skeleton-circle" />
            <div className="skeleton-row-body">
              <span className="skeleton short" />
              <span className="skeleton" />
              <span className="skeleton short" />
            </div>
            <span className="skeleton skeleton-btn" />
          </div>
        ))}
      </div>
    );
  }
  if (variant === 'table') {
    return (
      <div className="card skeleton-table" role="status" aria-busy="true" aria-label={label}>
        <span className="sr-only">{label}</span>
        <div className="skeleton-table-head">
          <span className="skeleton" />
          <span className="skeleton" />
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
        {Array.from({ length: count }, (_, i) => (
          <div className="skeleton-table-row" key={i}>
            <span className="skeleton" />
            <span className="skeleton" />
            <span className="skeleton short" />
            <span className="skeleton short" />
          </div>
        ))}
      </div>
    );
  }
  if (variant === 'agenda') {
    return (
      <div className="skeleton-agenda" role="status" aria-busy="true" aria-label={label}>
        <span className="sr-only">{label}</span>
        <div className="card skeleton-featured">
          <span className="skeleton short" />
          <span className="skeleton" />
          <span className="skeleton short" />
        </div>
        <div className="agenda-list">
          {Array.from({ length: count }, (_, i) => (
            <div className="card skeleton-card" key={i}>
              <span className="skeleton short" />
              <span className="skeleton" />
              <span className="skeleton short" />
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="grid-3" role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, i) => (
        <div className="card skeleton-card" key={i}>
          <span className="skeleton skeleton-circle" />
          <span className="skeleton" />
          <span className="skeleton short" />
          <span className="skeleton skeleton-btn" />
        </div>
      ))}
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  const { tx } = useI18n();
  return (
    <nav aria-label={tx('Ruta de navegación')} className="breadcrumbs">
      <ol>
        {items.map((item, index) => {
          const current = index === items.length - 1 || !item.href;
          return (
            <li key={`${item.label}-${index}`}>
              {current ? (
                <span aria-current={index === items.length - 1 ? 'page' : undefined}>{item.label}</span>
              ) : (
                <a href={item.href}>{item.label}</a>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function Avatar({ name, src }: { name: string; src?: string }) {
  const [failed, setFailed] = useState<string>();
  return (
    <span className="avatar" aria-hidden="true">
      {src && src !== failed ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} /> : initials(name)}
    </span>
  );
}

export function FieldError({ message, id }: { message?: string; id?: string }) {
  const { language } = useI18n();
  return message ? (
    <small className="field-error" id={id}>
      {validationText(message, language)}
    </small>
  ) : null;
}
