import type { ReactNode } from 'react';
import AppShell from './AppShell';
import Agenda from './Agenda';
import AdminPanel from './AdminPanel';
import { Empty } from './UI';
import { Auth, destination } from './Auth';
import EmailVerification from './EmailVerification';
import PasswordRecovery from './PasswordRecovery';
import Notifications from './Notifications';
import { Catalog, HowItWorks, ProfessionalProfile } from './Catalog';
import { ProfessionalPanel, RequestDetail, RequestList, RequestWizard } from './Requests';
import { Profile } from './Profile';
import { I18nProvider, useI18n } from '../i18n/I18n';

export { NavigationLinks } from './AppShell';

export default function App({initialPath,children}:{initialPath:string;children?:ReactNode}) {
 return <I18nProvider><AppRoutes initialPath={initialPath}>{children}</AppRoutes></I18nProvider>;
}

function AppRoutes({initialPath,children}:{initialPath:string;children?:ReactNode}) {
 const {tx}=useI18n();
 return <AppShell initialPath={initialPath} renderPage={({path,user,onAvailability})=>{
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
   case '/verificar-correo':return <EmailVerification destination={destination}/>;
   case '/registro':return <Auth register/>;
   case '/recuperar-contrasena':return <PasswordRecovery/>;
   case '/servicios':return <Catalog>{children}</Catalog>;
   case '/profesional':return <ProfessionalProfile user={user}/>;
   case '/solicitar':return <RequestWizard user={user!}>{children}</RequestWizard>;
   case '/mis-solicitudes':return <RequestList user={user!}/>;
   case '/notificaciones':return <Notifications/>;
   case '/solicitud':return <RequestDetail user={user!}/>;
   case '/agenda':return <Agenda professional={user?.role==='professional'}/>;
   case '/perfil':return <Profile user={user!}/>;
   case '/panel-profesional':return user?.role==='professional'?<ProfessionalPanel user={user} onAvailability={onAvailability}/>:<Empty title={tx("Este panel es para profesionales")} href="/" label={tx("Ir a mi inicio")}>{tx("Desde tu cuenta de cliente puedes buscar profesionales y crear solicitudes.")}</Empty>;
   case '/como-funciona':return <HowItWorks/>;
   default:return <Empty title={tx("Esta página no está disponible")} href="/" label={tx("Volver al inicio")}>{tx("Puedes continuar desde el inicio de HogarPro.")}</Empty>;
  }
 }}/>;
}
