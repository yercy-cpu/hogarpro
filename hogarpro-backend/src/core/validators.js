import { z } from 'zod';
import { ApiError } from './errors.js';
import { profileExtrasSchema } from '../modules/account/account-profile.js';
import { pointSchema } from '../modules/requests/tracking.js';

export const text = (min, max) => z.string().trim().min(min).max(max);

export const phone = z
  .string()
  .regex(/^9[0-9]{8}$/, 'Ingresa un celular peruano válido de 9 dígitos que inicie con 9.');

export function id(value) {
  if (!/^\d{1,10}$/.test(String(value)) || Number(value) < 1) {
    throw new ApiError(400, 'Identificador no válido.');
  }
  return Number(value);
}

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(190),
  password: z.string().min(1).max(72),
  access: z.literal('admin').optional(),
});

export const registerSchema = z
  .object({
    name: text(3, 100),
    email: z.string().trim().toLowerCase().email().max(190),
    phone,
    password: z.string().min(8).max(72),
    role: z.enum(['client', 'professional']),
    district: text(3, 100),
    category_id: z.number().int().positive().optional(),
    experience_years: z.number().int().min(0).max(60).optional(),
    bio: text(10, 1500).optional(),
  })
  .superRefine((d, c) => {
    if (d.role === 'professional' && (!d.category_id || d.experience_years === undefined || !d.bio)) {
      c.addIssue({
        code: 'custom',
        path: ['category_id'],
        message: 'Completa tu especialidad, experiencia y descripción.',
      });
    }
  });

export const profileSchema = profileExtrasSchema.extend({
  name: text(3, 100),
  phone,
  district: text(3, 100),
  bio: text(10, 1500).optional(),
  experience_years: z.number().int().min(0).max(60).optional(),
  category_ids: z.array(z.number().int().positive()).min(1).max(6).optional(),
});

export const requestSchema = z
  .object({
    submission_key: z.uuid().optional(),
    destination: pointSchema.optional().nullable(),
    category_id: z.number().int().positive(),
    professional_id: z.number().int().positive(),
    description: text(10, 1500),
    address: text(5, 200),
    district: text(3, 100),
    reference: z.string().trim().max(250).default(''),
    preferred_when: z.enum(['soon', 'scheduled']),
    preferred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    preferred_time: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
    attachments: z.array(z.object({ name: text(1, 100), data: z.string().max(2800000) })).max(3).default([]),
  })
  .superRefine((d, c) => {
    if (d.preferred_when === 'scheduled' && (!d.preferred_date || !d.preferred_time)) {
      c.addIssue({ code: 'custom', path: ['preferred_date'], message: 'Selecciona fecha y hora.' });
    }
  });

export const requestStatusFilter = z
  .enum([
    'all',
    'pending',
    'accepted',
    'rejected',
    'cancelled',
    'completed',
    'quoted',
    'contracted',
    'en_route',
    'arrived',
    'in_progress',
    'awaiting_confirmation',
  ])
  .default('all');
