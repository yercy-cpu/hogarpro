import type { ReactNode } from 'react';
import { useI18n } from '../../i18n/I18n';
import { Breadcrumbs } from '../UI';
import { periods, sections, sidebarGroups, type Period, type Section } from './adminConfig';

export function AdminNavigation({ section }: { section: Section }) {
 const { tx } = useI18n();
 return <nav aria-label={tx('Secciones de administración')} className="admin-side-links">
  {sidebarGroups.map(group => <div key={group.label} className="admin-side-group">
   <p>{tx(group.label)}</p>
   {group.items.map(key => <a key={key} aria-current={key === section ? 'page' : undefined} href={key === 'overview' ? '/admin' : '/admin/' + key}>{tx(sections[key])}</a>)}
  </div>)}
 </nav>;
}

export function PeriodSelect({ period }: { period: Period }) {
 const { tx } = useI18n();
 return <label className="field">{tx('Periodo')}<select name="period" defaultValue={period}>
  {Object.entries(periods).map(([key, label]) => <option key={key} value={key}>{tx(label)}</option>)}
 </select></label>;
}

export function AdminShell({ section, requestCode, children }: { section: Section; requestCode?: string; children: ReactNode }) {
 const { t, tx } = useI18n();
 const breadcrumbs = [
  { label: t('nav.home'), href: '/' },
  { label: tx('Panel de administración'), href: section === 'overview' && !requestCode ? undefined : '/admin' },
  ...(section !== 'overview' ? [{ label: tx(sections[section]), href: requestCode ? '/admin/' + section : undefined }] : []),
  ...(requestCode ? [{ label: requestCode }] : []),
 ];
 return <div className="admin-panel admin-shell">
  <aside className="card admin-sidebar"><AdminNavigation section={section} /></aside>
  <div className="admin-content">
   <Breadcrumbs items={breadcrumbs} />
   <div className="page-head"><h1>{requestCode ? tx('Solicitud {0}', { 0: requestCode }) : tx(sections[section])}</h1></div>
   {children}
  </div>
 </div>;
}

export default AdminShell;
