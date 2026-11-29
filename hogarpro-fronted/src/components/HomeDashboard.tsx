import marketplaceStyles from '../styles/marketplace.css?inline';
import dashboardStyles from '../styles/dashboard.css?inline';
import shellStyles from '../styles/shell.css?inline';
import interfaceStyles from '../styles/interface.css?inline';
import accessibilityStyles from '../styles/accessibility.css?inline';
import adminStyles from '../styles/admin.css?inline';
import AdminPanel from './AdminPanel';
import { ProfessionalPanel } from './Requests';
import type { User } from '../lib/api';

export default function HomeDashboard({ user, onAvailability }: { user: User; onAvailability: (available: boolean) => void }) {
  const roleStyle = user.role === 'admin' ? adminStyles : dashboardStyles;
  const styles = [marketplaceStyles, roleStyle, shellStyles, interfaceStyles, accessibilityStyles];
  return (
    <>
      <style>{styles.join('\n')}</style>
      {user.role === 'admin' ? <AdminPanel section="overview" /> : <ProfessionalPanel user={user} onAvailability={onAvailability} />}
    </>
  );
}
