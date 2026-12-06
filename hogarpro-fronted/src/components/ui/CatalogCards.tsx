import { useI18n } from '../../i18n/I18n';
import type { Category, Professional } from '../../lib/api';
import { isServiceScene, servicePhoto } from '../../lib/service-photos';
import { RatingStars, RecognitionBadge } from './Badges';
import { Avatar, Icon } from './Primitives';

export function ServiceCard({ category, selected = false }: { category: Category; selected?: boolean }) {
  const { categoryName, categoryDescription } = useI18n();
  return (
    <a
      className="service-card card"
      aria-current={selected ? 'page' : undefined}
      href={`/servicios?categoria=${encodeURIComponent(category.slug)}`}
    >
      <span className={`service-icon ${category.slug}`}>
        <Icon name={category.slug} size={24} />
      </span>
      <span className="service-content">
        <strong>{categoryName(category)}</strong>
        <small>{categoryDescription(category)}</small>
      </span>
      <Icon name="chevron" />
    </a>
  );
}

export function ServicePhotoCard({ category, selected = false }: { category: Category; selected?: boolean }) {
  const { categoryName, categoryDescription } = useI18n();
  const { slug } = category;
  if (!isServiceScene(slug)) return <ServiceCard category={category} selected={selected} />;
  return (
    <a
      className="service-photo-card card"
      href={`/servicios?categoria=${encodeURIComponent(slug)}`}
      aria-current={selected ? 'page' : undefined}
    >
      <img src={servicePhoto(slug, 320)} width="320" height="200" alt="" loading="lazy" decoding="async" />
      <span className="service-content">
        <strong>
          {categoryName(category)} <span aria-hidden="true">→</span>
        </strong>
        <small>{categoryDescription(category)}</small>
      </span>
    </a>
  );
}

export function ProfessionalCard({ professional: p, category }: { professional: Professional; category?: string }) {
  const { t, tx, language, categoryName } = useI18n();
  const selected = p.categories.find((c) => c.slug === category) ?? p.categories[0];
  const formattedRating = new Intl.NumberFormat(language === 'es' ? 'es-PE' : 'en-PE', {
    minimumFractionDigits: 1,
  }).format(Number(p.rating));
  return (
    <article className="professional-card card">
      <div className="professional-header">
        <Avatar name={p.name} src={p.has_photo ? `/api/professionals/${p.id}/photo` : undefined} />
        <div>
          <div className="pro-title-badges">
            <h3>{p.name}</h3>
            <RecognitionBadge level={p.recognition_level} />
          </div>
          <p className="specialty">{selected ? categoryName(selected) : t('common.services')}</p>
        </div>
      </div>
      <div className="professional-key-facts">
        <p className="rating">
          {p.review_count > 0 ? (
            <>
              <RatingStars rating={Number(p.rating)} numericText={formattedRating} />{' '}
              <span className="rating-reviews">({t('common.reviews', { count: p.review_count })})</span>
            </>
          ) : (
            tx('Aún no tiene reseñas')
          )}
        </p>
        <div className="professional-location-row">
          <span className="professional-zone">
            <span className="place-icon" aria-hidden="true" />
            {p.district}
          </span>
          <span className={p.available ? 'availability-pill available' : 'availability-pill'}>
            {t(p.available ? 'common.available' : 'common.unavailable')}
          </span>
        </div>
      </div>
      <div className="professional-secondary-meta">
        <span>
          {p.experience_years} {t('common.experienceYears')}
        </span>
        <span>{tx('Cotización sin costo antes de contratar')}</span>
      </div>
      <a
        className="btn btn-primary"
        href={`/profesional?id=${p.id}${category ? '&categoria=' + encodeURIComponent(category) : ''}`}
      >
        {t('common.profile')}
      </a>
    </article>
  );
}
