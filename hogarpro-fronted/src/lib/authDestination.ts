import type { User } from './api';

export function destination(user: User) {
 if (user.role === 'admin') return '/admin';
 const next = new URLSearchParams(window.location.search).get('next');
 return next && /^\/(solicitar|mis-solicitudes|profesional|solicitud|agenda)(\?|$)/.test(next)
  ? next
  : user.role === 'professional'
   ? '/panel-profesional'
   : '/';
}
