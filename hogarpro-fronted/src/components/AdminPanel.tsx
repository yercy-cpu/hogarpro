import '../styles/admin.css';
import AdminCredentials from './Credentials';
import AdminIncidents from './Incidents';
import CategoryEditor from './admin/AdminCategories';
import Overview, { StatisticsDashboard } from './admin/AdminOverview';
import AdminRequestDetail from './admin/AdminRequestDetail';
import Directory, { Results } from './admin/AdminSectionTable';
import AdminShell, { AdminNavigation, PeriodSelect } from './admin/AdminShell';
import type { Section } from './admin/adminConfig';

export { AdminNavigation, AdminShell, PeriodSelect, Overview, StatisticsDashboard, Directory, Results, AdminRequestDetail, CategoryEditor };

export default function AdminPanel({ section, requestCode }: { section: Section; requestCode?: string }) {
 return (
  <AdminShell section={section} requestCode={requestCode}>
   {section === 'requests' && requestCode ? (
    <AdminRequestDetail code={requestCode} />
   ) : section === 'overview' ? (
    <Overview />
   ) : section === 'incidents' ? (
    <AdminIncidents />
   ) : section === 'credentials' ? (
    <AdminCredentials />
   ) : (
    <Directory key={section} section={section} />
   )}
  </AdminShell>
 );
}
