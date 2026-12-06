import { useI18n } from '../../i18n/I18n';
import { ApiError, type Professional, type Review, type User } from '../../lib/api';
import { useQuery, useResource } from '../../lib/hooks';
import { Avatar, Breadcrumbs, Empty, ErrorBox, RatingStars, RecognitionBadge, Skeleton } from '../UI';

export function ProfessionalProfile({ user }: { user: User | null }) {
  const { t, tx, categoryName, language } = useI18n();
  const query = useQuery();
  const id = query?.get('id');
  const endpoint = id ? '/professionals/' + encodeURIComponent(id) : null;
  const reviews = useResource<{ reviews: Review[] }>(endpoint ? endpoint + '/reviews' : null);
  const resource = useResource<{ professional: Professional }>(endpoint);

  if (!query || resource.loading) return <Skeleton />;
  if (!id)
    return (
      <Empty title={tx('Elige un profesional')} href="/servicios" label={tx('Explorar servicios')}>
        {tx('Abre un perfil desde el catálogo para conocer sus detalles.')}
      </Empty>
    );
  if (resource.error)
    return resource.error instanceof ApiError && resource.error.status === 404 ? (
      <Empty title={resource.error.message} href="/servicios" label={tx('Volver a servicios')}>
        {tx('Explora otros profesionales para tu servicio.')}
      </Empty>
    ) : (
      <ErrorBox message={resource.error.message} retry={resource.retry} />
    );
  const professional = resource.data?.professional;
  if (!professional) return null;

  const { categories, name, bio, available, district, experience_years, review_count, rating } = professional;
  const selected =
    categories.find((category) => category.slug === query.get('categoria')) ??
    (categories.length === 1 ? categories[0] : undefined);
  const catalogUrl = selected ? '/servicios?categoria=' + encodeURIComponent(selected.slug) : '/servicios';
  const requestParams = new URLSearchParams({ profesional: String(professional.id) });
  if (selected) requestParams.set('categoria', selected.slug);
  const ratingLabel = new Intl.NumberFormat(language === 'en' ? 'en-PE' : 'es-PE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(rating);

  return (
    <div className="professional-profile-page">
      <Breadcrumbs
        items={[
          { label: t('nav.home'), href: '/' },
          { label: t('nav.services'), href: '/servicios' },
          ...(selected ? [{ label: categoryName(selected), href: catalogUrl }] : []),
          { label: name },
        ]}
      />
      <header className="card professional-profile-header">
        <div className="professional-profile-identity">
          <Avatar
            name={name}
            src={professional.has_photo ? `/api/professionals/${professional.id}/photo` : undefined}
          />
          <div>
            <div className="pro-title-badges">
              <h1>{name}</h1>
              <RecognitionBadge level={professional.recognition_level} showHint />
            </div>
            <p className="professional-specialties">{categories.map((category) => categoryName(category)).join(' · ')}</p>
            <p className="professional-district">
              <span className="place-icon" aria-hidden="true" />
              {district}
            </p>
          </div>
        </div>
        <div className="professional-profile-action">
          <span className={'badge ' + (available ? 'accepted' : 'cancelled')}>
            {tx(available ? 'Recibe nuevas solicitudes' : 'Solicitudes pausadas')}
          </span>
          {user?.role === 'professional' ? (
            <a className="btn btn-outline" href="/panel-profesional">
              {tx('Ir a mi panel profesional')}
            </a>
          ) : available ? (
            <a className="btn btn-primary" href={'/solicitar?' + requestParams}>
              {tx('Solicitar servicio')}
            </a>
          ) : (
            <a className="btn btn-outline" href={catalogUrl}>
              {tx('Ver otros profesionales')}
            </a>
          )}
        </div>
      </header>
      <p className="notice info professional-contact-note">
        {tx(
          'Por privacidad, el chat directo y el teléfono del profesional se habilitan al enviar o confirmar tu solicitud. La cotización no tiene costo.',
        )}
      </p>
      <section className="card professional-profile-about">
        <div>
          <h2>{tx('Sobre mi trabajo')}</h2>
          <p className="bio preserve-lines">{bio}</p>
          <h3>{tx('Servicios que ofrece')}</h3>
          <div className="filter-chips">
            {categories.map((category) => (
              <a
                href={'/servicios?categoria=' + encodeURIComponent(category.slug)}
                className="chip"
                key={category.id}
              >
                {categoryName(category)}
              </a>
            ))}
          </div>
        </div>
        <dl className="professional-profile-stats">
          <div>
            <dt>{tx('Experiencia')}</dt>
            <dd>
              {experience_years} {tx('años')}
            </dd>
          </div>
          <div>
            <dt>{tx('Calificación')}</dt>
            <dd>
              {review_count ? <RatingStars rating={Number(rating)} numericText={ratingLabel + ' / 5'} /> : tx('Nuevo')}
            </dd>
            {review_count > 0 && (
              <dd className="professional-review-count">{tx('{0} reseñas', { 0: review_count })}</dd>
            )}
          </div>
        </dl>
      </section>
      <section className="card professional-profile-reviews">
        <h2>{tx('Reseñas de servicios finalizados')}</h2>
        {reviews.loading ? (
          <p role="status">{tx('Consultando reseñas…')}</p>
        ) : reviews.error ? (
          <ErrorBox message={reviews.error.message} retry={reviews.retry} />
        ) : reviews.data?.reviews?.length ? (
          <div className="reviews-list">
            {reviews.data.reviews.map((review) => (
              <article className="review-item" key={review.id}>
                <div className="review-item-head">
                  <strong>{review.client_name}</strong>
                  <RatingStars rating={review.rating} numericText={`${review.rating}/5`} />
                </div>
                <p className="preserve-lines">{review.comment}</p>
              </article>
            ))}
          </div>
        ) : (
          <p>{tx('Aún no tiene reseñas')}</p>
        )}
      </section>
    </div>
  );
}

export default ProfessionalProfile;
