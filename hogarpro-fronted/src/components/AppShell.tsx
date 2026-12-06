import { useEffect, useState, type ReactNode } from 'react';
import { api, type User } from '../lib/api';
import { useResource } from '../lib/hooks';
import { Avatar, Icon, Empty, ErrorBox, Skeleton } from './UI';
import { LanguageSelector, useI18n } from '../i18n/I18n';
import ThemeToggle from './ThemeToggle';
import AccessibilityToggle from './AccessibilityToggle';
import ActionFeedback from './ActionFeedback';
import NotificationBell from './NotificationBell';
import PwaStatus from './PwaStatus';
import { notifySwLogout } from '../lib/pwa';

interface PageContext {
 path: string;
 user: User | null;
 onAvailability: (available: boolean) => void;
}

interface Session { user: User | null; homeCookieMigrated?: boolean }

export default function AppShell({initialPath,renderPage,initialSession,migrateHomeCookie=false}: {
 initialPath:string;renderPage:(context:PageContext)=>ReactNode;initialSession?:Session;migrateHomeCookie?:boolean;
}) {
 const {t,tx}=useI18n();
 const path=initialPath.replace(/\/$/,'')||'/';
 const session=useResource<Session>(migrateHomeCookie?'/auth/me?migrateHomeCookie=1':'/auth/me',initialSession);
 const [user,setUser]=useState<User|null>(initialSession?.user??null),[menu,setMenu]=useState(false),[loggingOut,setLoggingOut]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(!session.data)return;
  if(session.data.homeCookieMigrated){
   // One reload gives an existing session the same server-rendered home as a new login.
   try{
    if(!sessionStorage.getItem('hogarpro-home-session-migrated')){
     sessionStorage.setItem('hogarpro-home-session-migrated','1');
     window.location.reload();
     return;
    }
   }catch{}
  }
  setUser(session.data.user);
 },[session.data]);
 useEffect(()=>{if(!menu)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape'){setMenu(false);document.querySelector<HTMLButtonElement>('.menu-toggle')?.focus();}};document.addEventListener('keydown',close);return()=>document.removeEventListener('keydown',close);},[menu]);
 async function logout(){setLoggingOut(true);setError('');try{await api('/auth/logout',{method:'POST'});await notifySwLogout();window.location.assign('/ingresar');}catch(e){setError((e as Error).message);setLoggingOut(false);}}
 const home=user?.role==='admin'?'/admin':user?.role==='professional'?'/panel-profesional':'/';
 const adminPage=path==='/admin'||path.startsWith('/admin/');
 const privatePage=adminPage||['/solicitar','/mis-solicitudes','/solicitud','/mensajes','/panel-profesional','/perfil','/agenda'].includes(path);
 const next=typeof window==='undefined'?path:path+window.location.search;
 const verifyingPrivateSession=privatePage&&session.loading;
 const onAvailability = (available: boolean) => setUser(current => current ? {...current, available} : current);
 function loadingView(){
  return <>
   <p className="section-description" role="status">{tx('Verificando tu sesión…')}</p>
   {adminPage?<Skeleton variant="table" count={5}/>:path==='/mis-solicitudes'?<Skeleton variant="requests" count={3}/>:<Skeleton variant="cards" count={2}/>}
  </>;
 }
 function content(){
  if(verifyingPrivateSession)return loadingView();
  if(privatePage&&session.error)return <ErrorBox message={session.error.message} retry={session.retry}/>;
  if(privatePage&&!user){
   const gateTitle=path==='/mis-solicitudes'?'Mis solicitudes':adminPage?'Panel de administración':'Acceso a tu cuenta';
   return <section className="page-gate"><div className="page-head"><h1>{tx(gateTitle)}</h1></div><Empty title={tx("Inicia sesión para continuar")} href={adminPage?'/ingresar-admin':'/ingresar?next='+encodeURIComponent(next)} label={tx("Ingresar a mi cuenta")}>{tx("Así podrás guardar tus solicitudes y consultar su estado desde cualquier momento.")}</Empty></section>;
  }
  if(adminPage&&user?.role!=='admin')return <Empty title={tx("Acceso administrativo restringido")} href={home} label={tx("Volver al inicio")}>{tx("Esta sección requiere una cuenta administradora.")}</Empty>;
  return renderPage({path,user,onAvailability});
 }
 return <><header className={`site-header container ${user?.role==='professional'?'workspace-header':''}`}><nav className="nav" aria-label={t('nav.label')}><a href={home} className="logo">{tx("HogarPro")}</a>{!verifyingPrivateSession&&<><button type="button" className="menu-toggle" aria-expanded={menu} aria-controls={user?"navigation-links":"navigation-links navigation-preferences"} title={t(menu?'nav.close':'nav.menu')} onClick={()=>setMenu(!menu)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">{menu?<><path d="M6 6l12 12"/><path d="M18 6 6 18"/></>:<><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></>}</svg><span>{t(menu?'nav.close':'nav.menu')}</span></button><NavigationLinks user={user} path={path} home={home} menu={menu}/>{!user&&<div id="navigation-preferences" className={`nav-preferences ${menu?"open":""}`} role="group" aria-label={tx("Preferencias")}><LanguageSelector/><ThemeToggle/><AccessibilityToggle/></div>}</>}<div className="nav-actions">{user&&<NotificationBell user={user}/>}{verifyingPrivateSession?<span className="nav-loading" role="status" aria-label={t('nav.checking')}>{tx(adminPage?'Cargando panel…':'Verificando sesión…')}</span>:user?<details className="nav-user" onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();event.currentTarget.open=false;event.currentTarget.querySelector("summary")?.focus();}}} onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))event.currentTarget.open=false;}}><summary aria-label={t('nav.account')} title={t('nav.account')}><Avatar name={user.name}/><span>{user.name.split(' ')[0]}</span></summary><div className="user-menu"><a href="/perfil" className="account-identity"><Avatar name={user.name}/><span><strong>{user.name}</strong><small>{user.role==='admin'?tx('Administrador'):t(user.role==='client'?'nav.client':'nav.professional')}</small><b>{t('nav.profile')} →</b></span></a>
 <div className="account-links">
 <a href={user.role==='client'?'/mis-solicitudes':home}><Icon name={user.role==='client'?'requests':'home'}/>{user.role==='client'?t('nav.myRequests'):t('nav.panel')}</a>
 {user.role!=='admin'&&<a href="/mensajes"><Icon name="message"/>{tx('Mensajes')}</a>}
 {user.role!=='admin'&&<a href="/agenda"><span aria-hidden="true">▦</span>{tx('Mi agenda')}</a>}
 <a href="/como-funciona"><span aria-hidden="true">?</span>{t('nav.how')}</a>
 </div><fieldset className="account-preferences"><legend>{t('nav.appearance')}</legend><LanguageSelector/><ThemeToggle/><AccessibilityToggle/></fieldset>
 <button type="button" disabled={loggingOut} onClick={logout}>{t(loggingOut?'nav.leaving':'nav.logout')}</button></div></details>:<><a className="btn btn-outline" href="/ingresar">{t('nav.login')}</a><a className="btn btn-primary" href="/registro">{t('nav.register')}</a></>}</div></nav></header><main id="contenido" tabIndex={-1} className={`container page ${user?.role==='professional'?'workspace-page':''} ${path==='/'&&user?.role!=='professional'?'home-page':''}`}>{error&&<ErrorBox message={error}/>} {content()}</main><ActionFeedback/><PwaStatus/><footer className="container site-footer"><span>{t('nav.footer')}</span><span className="footer-meta"><span>{t('nav.coverage')}</span>{!user&&path!=='/ingresar-admin'&&<><span aria-hidden="true">·</span><a className="footer-admin-link" href="/ingresar-admin">{tx('Acceso de administrador')}</a></>}</span></footer></>;
}

export function NavigationLinks({user,path,home,menu=false}:{user:User|null;path:string;home:string;menu?:boolean}){
 const {t,tx}=useI18n();
 if(user?.role==='admin'){
  const adminLinks=[
   ['/admin','Resumen'],
   ['/admin/users','Usuarios'],
   ['/admin/credentials','Documentos'],
   ['/admin/categories','Categorías'],
   ['/admin/requests','Solicitudes'],
   ['/admin/quotes','Cotizaciones'],
   ['/admin/incidents','Incidencias'],
  ] as const;
  return <div id="navigation-links" className={`nav-links admin-nav-links ${menu?'open':''}`}>
   <a className="admin-desktop-overview-link" href="/admin" aria-current={path==='/admin'?'page':path.startsWith('/admin/')?'location':undefined}>{tx('Panel de administración')}</a>
   {adminLinks.map(([href,label])=><a key={href} className="admin-mobile-section-link" href={href} aria-current={path===href?'page':href==='/admin/requests'&&path.startsWith('/admin/requests/')?'location':undefined}>{tx(label)}</a>)}
   <a className="nav-profile-mobile-link" href="/perfil" aria-current={path==='/perfil'?'page':undefined}>{t('nav.profile')}</a>
  </div>;
 }
 return <div id="navigation-links" className={`nav-links ${menu?'open':''}`}>
  <a className={path===home?'active':''} aria-current={path===home?'page':undefined} href={home}>{t(user?.role==='professional'?'nav.panel':'nav.home')}</a>
  {user?.role!=='professional'&&<a aria-current={path==='/servicios'?'page':['/profesional','/solicitar'].includes(path)?'location':undefined} href="/servicios">{t('nav.services')}</a>}
  {!user&&<a href="/como-funciona" aria-current={path==='/como-funciona'?'page':undefined}>{t('nav.how')}</a>}
  <a aria-current={path==='/mis-solicitudes'?'page':path==='/solicitud'?'location':undefined} href="/mis-solicitudes">{t(user?.role==='professional'?'nav.requests':'nav.myRequests')}</a>
  {user&&<><a className={path==='/mensajes'?'active':''} aria-current={path==='/mensajes'?'page':undefined} href="/mensajes">{tx('Mensajes')}</a><a className={path==='/agenda'?'active':''} aria-current={path==='/agenda'?'page':undefined} href="/agenda">{tx('Mi agenda')}</a><a className={`nav-profile-mobile-link${path==='/perfil'?' active':''}`} aria-current={path==='/perfil'?'page':undefined} href="/perfil">{t('nav.profile')}</a></>}
 </div>;
}
