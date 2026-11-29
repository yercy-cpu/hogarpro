import { lazy, Suspense, type ReactNode } from 'react';
import AppShell from './AppShell';
import { Empty, Skeleton } from './UI';
import { destination } from '../lib/authDestination';
import { I18nProvider, useI18n } from '../i18n/I18n';

export { NavigationLinks } from './AppShell';

const Agenda = lazy(() => import('./Agenda'));
const AdminPanel = lazy(() => import('./AdminPanel'));
const EmailVerification = lazy(() => import('./EmailVerification'));
const PasswordReset = lazy(() => import('./PasswordReset'));
const Auth = lazy(() => import('./Auth').then(m => ({ default: m.Auth })));
const Profile = lazy(() => import('./Profile').then(m => ({ default: m.Profile })));
const MessagesCenter = lazy(() => import('./MessagesCenter'));
const Catalog = lazy(() => import('./Catalog').then(m => ({ default: m.Catalog })));
const HowItWorks = lazy(() => import('./Catalog').then(m => ({ default: m.HowItWorks })));
const ProfessionalProfile = lazy(() => import('./Catalog').then(m => ({ default: m.ProfessionalProfile })));
const RequestWizard = lazy(() => import('./Requests').then(m => ({ default: m.RequestWizard })));
const RequestList = lazy(() => import('./Requests').then(m => ({ default: m.RequestList })));
const RequestDetail = lazy(() => import('./Requests').then(m => ({ default: m.RequestDetail })));
const ProfessionalPanel = lazy(() => import('./Requests').then(m => ({ default: m.ProfessionalPanel })));

function routeSkeleton(path: string) {
 if (path.startsWith('/admin')) return <Skeleton variant="table" count={5} />;
 if (path === '/mis-solicitudes') return <Skeleton variant="requests" count={4} />;
 if (path === '/agenda') return <Skeleton variant="agenda" count={3} />;
 return <Skeleton variant="cards" count={3} />;
}

export default function App({initialPath,children}:{initialPath:string;children?:ReactNode}) {
 return <I18nProvider><AppRoutes initialPath={initialPath}>{children}</AppRoutes></I18nProvider>;
}

function AppRoutes({initialPath,children}:{initialPath:string;children?:ReactNode}) {
 const {tx}=useI18n();
 return <AppShell initialPath={initialPath} renderPage={({path,user,onAvailability})=>{
  const view = (() => {
   switch(path){
    case '/admin':return <AdminPanel section="overview"/>;
    case '/admin/users':return <AdminPanel section="users"/>;
    case '/admin/categories':return <AdminPanel section="categories"/>;
    case '/admin/requests':return <AdminPanel section="requests"/>;
    case '/admin/quotes':return <AdminPanel section="quotes"/>;
    case '/admin/incidents':return <AdminPanel section="incidents"/>;
    case '/admin/credentials':return <AdminPanel section="credentials"/>;
    case '/ingresar':return <Auth/>;
    case '/ingresar-admin':return <Auth adminAccess/>;
    case '/recuperar-contrasena':return <PasswordReset/>;
    case '/verificar-correo':return <EmailVerification destination={destination}/>;
    case '/registro':return <Auth register/>;
    case '/servicios':return <Catalog>{children}</Catalog>;
    case '/profesional':return <ProfessionalProfile user={user}/>;
    case '/solicitar':return <RequestWizard user={user!}>{children}</RequestWizard>;
    case '/mis-solicitudes':return <RequestList user={user!}/>;
    case '/solicitud':return <RequestDetail user={user!}/>;
    case '/mensajes':return <MessagesCenter user={user!}/>;
    case '/agenda':return <Agenda professional={user?.role==='professional'}/>;
    case '/perfil':return <Profile user={user!}/>;
    case '/panel-profesional':return user?.role==='professional'?<ProfessionalPanel user={user} onAvailability={onAvailability}/>:<Empty title={tx("Este panel es para profesionales")} href="/" label={tx("Ir a mi inicio")}>{tx("Desde tu cuenta de cliente puedes buscar profesionales y crear solicitudes.")}</Empty>;
    case '/como-funciona':return <HowItWorks/>;
    default:return <Empty title={tx("Esta página no está disponible")} href="/" label={tx("Volver al inicio")}>{tx("Puedes continuar desde el inicio de HogarPro.")}</Empty>;
   }
  })();
  return <Suspense fallback={routeSkeleton(path)}>{view}</Suspense>;
 }}/>;
}
