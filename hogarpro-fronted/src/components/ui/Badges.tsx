import { useI18n } from '../../i18n/I18n';
import { statuses, type RecognitionLevel, type RequestStatus } from '../../lib/api';
import type { FeedbackState } from '../../lib/multimodal';
import StatusIcon from '../StatusIcon';

const recognitionLabels: Record<Exclude<RecognitionLevel, null>, string> = {
  verified: 'Verificado',
  featured: 'Destacado',
  expert: 'Experto',
};

const recognitionDescriptions: Record<Exclude<RecognitionLevel, null>, string> = {
  verified: 'Documentos validados por HogarPro.',
  featured: 'Documentos validados, 4.5+ estrellas y al menos 5 reseñas.',
  expert: 'Documentos validados, 4.8+ estrellas y al menos 15 reseñas.',
};

export function RecognitionBadge({ level, showHint = false }: { level?: RecognitionLevel; showHint?: boolean }) {
  const { tx } = useI18n();
  if (!level || !(level in recognitionLabels)) return null;
  const label = tx(recognitionLabels[level]);
  const description = tx(recognitionDescriptions[level]);
  const badge = (
    <span
      className={`recognition-badge is-${level}`}
      title={description}
      data-tooltip={description}
      tabIndex={0}
      aria-label={`${tx('Nivel de reconocimiento')}: ${label}. ${description}`}
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {level === 'verified' ? (
          <>
            <path d="M12 2 4 6v6c0 5 3.4 9.6 8 11 4.6-1.4 8-6 8-11V6l-8-4Z" />
            <path d="m9 12 2 2 4-4" />
          </>
        ) : level === 'featured' ? (
          <polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2" />
        ) : (
          <>
            <circle cx="12" cy="8" r="6" />
            <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
          </>
        )}
      </svg>
      <span>{label}</span>
    </span>
  );
  if (!showHint) return badge;
  return (
    <span className="recognition-badge-wrap">
      {badge}
      <small className="recognition-legend">{description}</small>
    </span>
  );
}

export function RatingStars({
  rating,
  numericText,
  className = '',
}: {
  rating: number;
  numericText?: string;
  className?: string;
}) {
  const { tx } = useI18n();
  const clamped = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  const label = tx('{0} de 5 estrellas', { 0: Number(rating).toFixed(Number.isInteger(Number(rating)) ? 0 : 1) });
  return (
    <span className={`review-stars ${className}`.trim()} aria-label={label}>
      <span aria-hidden="true">
        {'★'.repeat(clamped)}
        {'☆'.repeat(5 - clamped)}
      </span>
      {numericText && <span className="rating-numeric">{numericText}</span>}
    </span>
  );
}

export type BadgeTone = 'success' | 'warning' | 'info' | 'danger' | 'neutral';

const requestStatusTone: Record<RequestStatus, BadgeTone> = {
  pending: 'warning',
  quoted: 'warning',
  awaiting_confirmation: 'warning',
  en_route: 'info',
  arrived: 'info',
  in_progress: 'info',
  accepted: 'success',
  contracted: 'success',
  completed: 'success',
  rejected: 'danger',
  cancelled: 'danger',
};

export function StatusBadge({
  tone,
  icon,
  label,
  className = '',
}: {
  tone: BadgeTone;
  icon: RequestStatus | FeedbackState | 'info';
  label: string;
  className?: string;
}) {
  const { tx } = useI18n();
  return (
    <span className={`badge tone-${tone} ${className}`.trim()}>
      <StatusIcon status={icon} />
      <span>{tx(label)}</span>
    </span>
  );
}

export function Badge({ status, label }: { status: RequestStatus; label?: string }) {
  const { tx } = useI18n();
  return (
    <span className={`badge ${status} tone-${requestStatusTone[status]}`}>
      <StatusIcon status={status} />
      <span>{tx(label ?? statuses[status])}</span>
    </span>
  );
}
