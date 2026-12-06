import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useI18n } from '../../i18n/I18n';
import { serviceSearchQuery } from '../../i18n/messages';
import type { Category, Professional } from '../../lib/api';
import { useQuery, useResource } from '../../lib/hooks';
import { Button, ErrorBox, Empty, PartialStateBanner, ProfessionalCard, Skeleton } from '../UI';

type CatalogFilters = { district: string; available: string; min_rating: string; sort: string };
type CatalogSearch = CatalogFilters & { q: string; category: string; page: number };
const defaultFilters: CatalogFilters = { district: '', available: '', min_rating: '', sort: 'name' };
const defaultSearch: CatalogSearch = { ...defaultFilters, q: '', category: '', page: 1 };
const catalogPageSize = 12;

function CatalogResults({
  search,
  selected,
  filtered,
  reset,
  onPageChange,
}: {
  search: CatalogSearch;
  selected?: Category;
  filtered: boolean;
  reset: () => void;
  onPageChange: (nextPage: number) => void;
}) {
  const { t, tx, categoryName } = useI18n();
  const searchParams = new URLSearchParams({
    district: search.district,
    available: search.available,
    min_rating: search.min_rating,
    sort: search.sort,
    category: search.category,
    q: serviceSearchQuery(search.q),
    page: String(search.page),
    limit: String(catalogPageSize),
  });
  const pros = useResource<{
    professionals: Professional[];
    page?: number;
    limit?: number;
    total?: number;
    hasNext?: boolean;
  }>('/professionals?' + searchParams);
  const professionals = pros.data?.professionals ?? [];
  const total = pros.data?.total ?? professionals.length;
  const hasNext = Boolean(pros.data?.hasNext);
  const totalPages = Math.max(1, Math.ceil(total / catalogPageSize));
  const title =
    search.category === 'limpieza'
      ? t('catalog.cleaningProfessionals')
      : selected
        ? t('catalog.categoryProfessionals', { category: categoryName(selected) })
        : t('catalog.professionals');

  return (
    <section className="catalog-result-section" aria-labelledby="catalog-result-heading">
      <div className="catalog-results">
        <div className="catalog-result-title">
          <h2 id="catalog-result-heading" tabIndex={-1}>
            {title}
          </h2>
          {!pros.loading && !pros.error && (
            <p className="result-count" role="status">
              {t(total === 1 ? 'catalog.oneMatch' : 'catalog.matches', { count: total })}
            </p>
          )}
        </div>
        {filtered && (
          <Button type="button" variant="quiet" onClick={reset}>
            {tx('Quitar filtros')}
          </Button>
        )}
      </div>
      {pros.partial && <PartialStateBanner loading={pros.loading} onRefresh={pros.retry} />}
      {pros.loading ? (
        <Skeleton variant="cards" count={6} />
      ) : pros.error ? (
        <ErrorBox message={pros.error.message} retry={pros.retry} />
      ) : professionals.length ? (
        <>
          <div className="grid-3 catalog-professionals">
            {professionals.map((professional) => (
              <ProfessionalCard professional={professional} category={search.category} key={professional.id} />
            ))}
          </div>
          {(search.page > 1 || hasNext) && (
            <nav className="pagination" aria-label={tx('Paginación')}>
              <Button
                type="button"
                variant="outline"
                disabled={search.page <= 1}
                onClick={() => onPageChange(search.page - 1)}
              >
                {tx('Anterior')}
              </Button>
              <span className="pagination-status">{tx('Página {0} de {1}', { 0: search.page, 1: totalPages })}</span>
              <Button
                type="button"
                variant="outline"
                disabled={!hasNext}
                onClick={() => onPageChange(search.page + 1)}
              >
                {tx('Siguiente')}
              </Button>
            </nav>
          )}
        </>
      ) : (
        <Empty
          title={tx('No encontramos coincidencias')}
          action={
            <Button type="button" variant="outline" onClick={reset}>
              {tx('Ver todos los servicios')}
            </Button>
          }
        >
          {tx('Prueba con otro nombre o con una categoría diferente.')}
        </Empty>
      )}
    </section>
  );
}

export function Catalog({ children }: { children?: ReactNode }) {
  const { t, tx, categoryName } = useI18n();
  const filtersPanel = useRef<HTMLDetailsElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const categorySelect = useRef<HTMLSelectElement>(null);
  const query = useQuery();
  const [draft, setDraft] = useState(defaultSearch);
  const [search, setSearch] = useState<CatalogSearch | null>(null);
  const cats = useResource<{ categories: Category[] }>('/categories');

  function syncUrl(next: CatalogSearch) {
    const params = new URLSearchParams({
      q: next.q,
      categoria: next.category,
      district: next.district,
      available: next.available,
      min_rating: next.min_rating,
      sort: next.sort === 'name' ? '' : next.sort,
      page: next.page > 1 ? String(next.page) : '',
    });
    for (const [key, value] of Object.entries(Object.fromEntries(params))) {
      if (!value) params.delete(key);
    }
    window.history.replaceState(null, '', '/servicios' + (params.size ? '?' + params : ''));
  }

  useEffect(() => {
    if (!query) return;
    const sort = query.get('sort') || 'name';
    const rawPage = Number(query.get('page') || 1);
    const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 10000 ? rawPage : 1;
    const initial = {
      q: query.get('q') || '',
      category: query.get('categoria') || '',
      district: query.get('district') || '',
      available: query.get('available') || '',
      min_rating: query.get('min_rating') || '',
      sort: ['name', 'rating', 'experience'].includes(sort) ? sort : 'name',
      page,
    };
    setDraft(initial);
    setSearch(initial);
  }, [query]);

  function update<K extends keyof CatalogSearch>(key: K, value: CatalogSearch[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  function currentQuery() {
    const input = form.current?.querySelector<HTMLInputElement>('[data-voice-search] input');
    return String(input?.value ?? draft.q).trim();
  }
  function applySearch(next: CatalogSearch) {
    setDraft(next);
    setSearch(next);
    syncUrl(next);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') ?? draft.q).trim();
    applySearch({ ...draft, q, page: 1 });
    if (filtersPanel.current?.open) {
      filtersPanel.current.open = false;
      filtersPanel.current.querySelector('summary')?.focus();
    }
  }
  function changePage(nextPage: number) {
    if (!search) return;
    const next = { ...search, page: Math.max(1, nextPage) };
    setDraft(next);
    setSearch(next);
    syncUrl(next);
    requestAnimationFrame(() => {
      const heading = document.getElementById('catalog-result-heading');
      heading?.focus();
      heading?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  function reset() {
    const input = form.current?.querySelector<HTMLInputElement>('[data-voice-search] input');
    if (input) input.value = '';
    setDraft(defaultSearch);
    setSearch(defaultSearch);
    if (filtersPanel.current) filtersPanel.current.open = false;
    window.history.replaceState(null, '', '/servicios');
    categorySelect.current?.focus();
  }

  const categories = cats.data?.categories ?? [];
  const selected = categories.find((category) => category.slug === search?.category);
  const appliedCount = [
    search?.district,
    search?.available,
    search?.min_rating,
    search?.sort && search.sort !== 'name',
  ].filter(Boolean).length;
  const filtered = Boolean(search && (search.q || search.category || appliedCount));
  const quickBar = (
    <div className="catalog-quick-bar">
      {categories.length > 0 && (
        <div className="catalog-category-chips" role="group" aria-label={t('catalog.categories')}>
          <button
            type="button"
            className={'chip ' + (!search?.category ? 'active' : '')}
            aria-pressed={!search?.category}
            onClick={() => applySearch({ ...draft, q: currentQuery(), category: '', page: 1 })}
          >
            {tx('Todos')}
          </button>
          {categories.map((category) => (
            <button
              type="button"
              key={category.id}
              className={'chip ' + (search?.category === category.slug ? 'active' : '')}
              aria-pressed={search?.category === category.slug}
              onClick={() => applySearch({ ...draft, q: currentQuery(), category: category.slug, page: 1 })}
            >
              {categoryName(category)}
            </button>
          ))}
        </div>
      )}
      <div className="catalog-quick-filters" role="group" aria-label={tx('Filtros rápidos')}>
        <button
          type="button"
          className={'chip ' + (search?.available === 'true' ? 'active' : '')}
          aria-pressed={search?.available === 'true'}
          onClick={() =>
            applySearch({ ...draft, q: currentQuery(), available: search?.available === 'true' ? '' : 'true', page: 1 })
          }
        >
          {tx('Solo disponibles')}
        </button>
        <button
          type="button"
          className={'chip ' + (search?.min_rating === '4' ? 'active' : '')}
          aria-pressed={search?.min_rating === '4'}
          onClick={() =>
            applySearch({ ...draft, q: currentQuery(), min_rating: search?.min_rating === '4' ? '' : '4', page: 1 })
          }
        >
          {tx('4+ estrellas')}
        </button>
        <button
          type="button"
          className={'chip ' + (search?.sort === 'rating' ? 'active' : '')}
          aria-pressed={search?.sort === 'rating'}
          onClick={() =>
            applySearch({ ...draft, q: currentQuery(), sort: search?.sort === 'rating' ? 'name' : 'rating', page: 1 })
          }
        >
          {tx('Mejor calificación')}
        </button>
        <button
          type="button"
          className={'chip ' + (search?.sort === 'experience' ? 'active' : '')}
          aria-pressed={search?.sort === 'experience'}
          onClick={() =>
            applySearch({
              ...draft,
              q: currentQuery(),
              sort: search?.sort === 'experience' ? 'name' : 'experience',
              page: 1,
            })
          }
        >
          {tx('Mayor experiencia')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="catalog-page">
      <div className="page-head catalog-heading">
        <h1>{tx('La ayuda que tu hogar necesita')}</h1>
        <p>{tx('Explora servicios, conoce la experiencia de cada profesional y elige con información clara.')}</p>
      </div>
      <form className="toolbar card catalog-search" ref={form} onSubmit={submit}>
        <label className="field">
          {tx('Categoría')}
          <select
            ref={categorySelect}
            name="category"
            value={draft.category}
            onChange={(e) => applySearch({ ...draft, q: currentQuery(), category: e.target.value, page: 1 })}
          >
            <option value="">{tx('Todos los servicios')}</option>
            {draft.category && !categories.some((category) => category.slug === draft.category) && (
              <option value={draft.category}>{draft.category}</option>
            )}
            {categories.map((category) => (
              <option value={category.slug} key={category.id}>
                {categoryName(category)}
              </option>
            ))}
          </select>
        </label>
        <div className="search-form catalog-search-main">
          <div className="catalog-query">
            {children || (
              <input
                name="q"
                aria-label={tx('Buscar profesional o servicio')}
                maxLength={100}
                value={draft.q}
                onChange={(e) => update('q', e.target.value)}
              />
            )}
          </div>
          <Button type="submit">{tx('Buscar')}</Button>
        </div>
        <details className="catalog-filter-panel" ref={filtersPanel}>
          <summary>
            {tx('Filtros')}
            {appliedCount > 0 && ` (${appliedCount})`}
          </summary>
          <div className="catalog-filters">
            <label className="field">
              {tx('Zona de atención')}
              <input
                maxLength={100}
                placeholder={tx('Distrito o ciudad')}
                value={draft.district}
                onChange={(e) => update('district', e.target.value)}
              />
            </label>
            <label className="field">
              {tx('Disponibilidad')}
              <select
                value={draft.available}
                onChange={(e) => applySearch({ ...draft, q: currentQuery(), available: e.target.value, page: 1 })}
              >
                <option value="">{tx('Todos')}</option>
                <option value="true">{tx('Recibe nuevas solicitudes')}</option>
              </select>
            </label>
            <label className="field">
              {tx('Calificación mínima')}
              <select
                value={draft.min_rating}
                onChange={(e) => applySearch({ ...draft, q: currentQuery(), min_rating: e.target.value, page: 1 })}
              >
                <option value="">{tx('Todas las calificaciones')}</option>
                {[3, 4, 4.5].map((n) => (
                  <option key={n} value={n}>
                    {n}+
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {tx('Ordenar por')}
              <select
                value={draft.sort}
                onChange={(e) => applySearch({ ...draft, q: currentQuery(), sort: e.target.value, page: 1 })}
              >
                <option value="name">{tx('Nombre')}</option>
                <option value="rating">{tx('Mejor calificación')}</option>
                <option value="experience">{tx('Mayor experiencia')}</option>
              </select>
            </label>
            <Button type="button" variant="quiet" onClick={reset}>
              {tx('Limpiar búsqueda')}
            </Button>
          </div>
        </details>
      </form>
      {cats.error && (
        <ErrorBox
          message={tx('No pudimos cargar las categorías. Puedes seguir buscando por nombre o servicio.')}
          retry={cats.retry}
        />
      )}
      <div className="catalog-sections">
        {quickBar}
        {search ? (
          <CatalogResults
            key={JSON.stringify(search)}
            search={search}
            selected={selected}
            filtered={filtered}
            reset={reset}
            onPageChange={changePage}
          />
        ) : (
          <Skeleton />
        )}
      </div>
    </div>
  );
}

export default Catalog;
