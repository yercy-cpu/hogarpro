import { statuses, type RequestStatus } from '../../lib/api';

export const sections = {
 overview: 'Resumen',
 users: 'Usuarios',
 categories: 'Categorías',
 requests: 'Solicitudes',
 quotes: 'Cotizaciones',
 incidents: 'Incidencias',
 credentials: 'Documentos',
} as const;

export type Section = keyof typeof sections;
export type Listing = Exclude<Section, 'overview' | 'incidents' | 'credentials'>;
export type Row = Record<string, string | number | null> & { id: number };

export const periods = {
 '7': 'Últimos 7 días',
 '30': 'Últimos 30 días',
 all: 'Todo el historial',
} as const;

export type Period = keyof typeof periods;
export type Point = { date: string; total: number };
export type Statistics = {
 totals: { requests: number; completed: number; cancelled: number };
 available: number;
 unresolvedIncidents: number;
 pendingCredentials?: number;
 today: string;
 states: { status: RequestStatus; total: number }[];
 categories: { name: string; total: number }[];
 series: Point[];
 activity: { id: number; request_id: number; status: RequestStatus; created_at: string; category: string }[];
};

export const columns: Record<Listing, readonly [string, string][]> = {
 users: [['name', 'Nombre'], ['email', 'Correo'], ['phone', 'Celular'], ['role', 'Rol'], ['district', 'Distrito y ciudad'], ['email_verified', 'Verificación'], ['available', 'Disponibilidad'], ['actions', 'Acciones']],
 categories: [['name', 'Categoría'], ['description', 'Descripción'], ['professionals', 'Profesionales'], ['enabled', 'Estado'], ['edit', 'Editar categoría']],
 requests: [['id', 'Solicitud'], ['category', 'Categoría'], ['client_name', 'Cliente'], ['professional_name', 'Profesional'], ['status', 'Estado'], ['created_at', 'Fecha de registro'], ['booking_start', 'Horario confirmado']],
 quotes: [['id', 'Cotización'], ['request_id', 'Solicitud'], ['category', 'Categoría'], ['status', 'Estado'], ['amount', 'Importe cotizado'], ['starts_at', 'Horario propuesto']],
};

export const quoteStates: Record<string, string> = {
 pending: 'Pendiente de respuesta',
 accepted: 'Aceptada',
 rejected: 'Rechazada',
 superseded: 'Reemplazada',
};

export const filters: Record<Listing, Record<string, string>> = {
 users: {
  client: 'Clientes registrados',
  professional: 'Profesionales registrados',
  available: 'Profesionales disponibles',
  verified: 'Cuentas verificadas',
  unverified: 'Pendientes de verificación',
 },
 categories: {},
 requests: { active: 'Atenciones activas', ...statuses },
 quotes: quoteStates,
};

export const sidebarGroups: { label: string; items: Section[] }[] = [
 { label: 'Administración', items: ['overview'] },
 { label: 'Personas y catálogo', items: ['users', 'credentials', 'categories'] },
 { label: 'Operación', items: ['requests', 'quotes', 'incidents'] },
];

export const reference = (id: number | string) => `HP-${String(id).padStart(4, '0')}`;

export function listUrl(
 section: Listing,
 filter = '',
 q = '',
 page = 1,
 period: Period = 'all',
 sort: 'newest' | 'oldest' = 'newest',
) {
 const params = new URLSearchParams();
 if (filter) params.set('filter', filter);
 if (q) params.set('q', q);
 if (section === 'requests' && period !== 'all') params.set('period', period);
 if (section === 'requests' && sort !== 'newest') params.set('sort', sort);
 if (page > 1) params.set('page', String(page));
 return '/admin/' + section + (params.size ? '?' + params : '');
}

export function parsePeriod(value: string | null, fallback: Period = 'all'): Period {
 return value && Object.hasOwn(periods, value) ? (value as Period) : fallback;
}
