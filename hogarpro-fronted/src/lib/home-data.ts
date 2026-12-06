import type { Category, Professional, ServiceRequest, User } from './api';
import { activeRequest } from './requestPresentation';

export type ActivityRequest = Pick<ServiceRequest,
  'id' | 'status' | 'category_name' | 'professional_name' | 'created_at' | 'updated_at' |
  'booking_start' | 'booking_end' | 'preferred_when' | 'preferred_date' | 'preferred_time'> & {
    quoteSlot?: { start: string; end: string };
  };

export interface HomeData {
  session?: { user: User | null };
  activity?: { requests: ActivityRequest[] };
  categories?: { categories: Category[] };
  professionals?: { professionals: Professional[] };
}

export const homeSessionCookie = 'hogarpro_session';

export async function loadSession(sessionToken?: string): Promise<{ user: User | null } | undefined> {
  if (!sessionToken || !/^[a-f0-9]{64}$/.test(sessionToken)) {
    return { user: null };
  }
  const origin = process.env.HOGARPRO_API_ORIGIN || 'http://127.0.0.1:3001';
  try {
    const response = await fetch(new URL('/api/auth/me', origin), {
      signal: AbortSignal.timeout(1200),
      redirect: 'error',
      headers: { Cookie: homeSessionCookie + '=' + sessionToken },
    });
    if (!response.ok) return undefined;
    const data = await response.json() as { user: User | null };
    return { user: data.user ?? null };
  } catch {
    return undefined;
  }
}

export async function loadHomeData(sessionToken?: string): Promise<HomeData> {
  const origin = process.env.HOGARPRO_API_ORIGIN || 'http://127.0.0.1:3001';
  const signal = AbortSignal.timeout(900);
  async function get<T>(endpoint: string, authenticated = false): Promise<T | undefined> {
    try {
      const response = await fetch(new URL('/api' + endpoint, origin), {
        signal,
        redirect: 'error',
        headers: authenticated ? { Cookie: homeSessionCookie + '=' + sessionToken } : {},
      });
      return response.ok ? await response.json() as T : undefined;
    } catch {
      return undefined;
    }
  }

  async function personalData(): Promise<Pick<HomeData, 'session' | 'activity'>> {
    if (!sessionToken || !/^[a-f0-9]{64}$/.test(sessionToken)) return {};
    const result = await get<{ user: User | null }>('/auth/me', true);
    if (!result) return {};
    const { user } = result;
    if (!user) return { session: { user: null } };
    const session = { user: {
      id: user.id, role: user.role, name: user.name, district: user.district,
      available: user.available, email: '', phone: '',
    } };
    if (user.role !== 'client') return { session };
    const resultActivity = await get<{ requests: ActivityRequest[] }>('/requests', true);
    if (!resultActivity) return { session };
    const active = activeRequest(resultActivity.requests);
    if (!active) return { session, activity: { requests: [] } };
    const { id, status, category_name, professional_name, created_at, updated_at,
      booking_start, booking_end, preferred_when, preferred_date, preferred_time } = active;
    const quote = status === 'quoted'
      ? (await get<{ request: Pick<ServiceRequest, 'quotes'> }>('/requests/' + id, true))?.request.quotes?.find(item => item.status === 'pending')
      : undefined;
    return { session, activity: { requests: [{ id, status, category_name, professional_name,
      created_at, updated_at, booking_start, booking_end, preferred_when, preferred_date, preferred_time,
      quoteSlot: quote ? { start: quote.starts_at, end: quote.ends_at } : undefined }] } };
  }

  const [categories, professionals, personal] = await Promise.all([
    get<{ categories: Category[] }>('/categories'),
    get<{ professionals: Professional[] }>('/professionals?limit=3&sort=rating'),
    personalData(),
  ]);
  return { ...personal, categories, professionals: professionals && { professionals: professionals.professionals.slice(0, 3) } };
}
