import { z } from 'zod';

export const userSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  mobile: z.string().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  role: z.string(),
  status: z.string().optional(),
});
export type User = z.infer<typeof userSchema>;

export const viharSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  startCity: z.string().nullish(),
  destination: z.string().nullish(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.string().default('planned'),
  approvalStatus: z.string().optional(),
  participants: z.number().optional(),
  distanceKm: z.number().nullish(),
  sanghId: z.string().optional(),
  createdBy: z.string().nullish(),
  photoVersion: z.string().nullish(),
  sadhuName: z.string().nullish(),
  sadhuCount: z.number().int().nullish(),
  sadhviName: z.string().nullish(),
  sadhviCount: z.number().int().nullish(),
  startSlot: z.string().nullish(),
  schedule: z.string().nullish(),
});
export type Vihar = z.infer<typeof viharSchema>;

export const registrationSchema = z.object({
  id: z.string().optional(),
  viharId: z.string(),
  userId: z.string(),
  createdAt: z.string().optional(),
});
export type Registration = z.infer<typeof registrationSchema>;

export const attendanceSchema = z.object({
  id: z.string().optional(),
  viharId: z.string(),
  userId: z.string(),
  date: z.string(),
  verified: z.boolean().optional(),
  punctual: z.boolean().optional(),
});
export type Attendance = z.infer<typeof attendanceSchema>;

const sanghSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string().nullish(),
});

export const snapshotSchema = z.object({
  currentUserId: z.string().min(1),
  state: z.object({
    users: z.array(userSchema),
    vihars: z.array(viharSchema),
    registrations: z.array(registrationSchema).default([]),
    attendance: z.array(attendanceSchema).default([]),
    announcements: z.array(z.unknown()).default([]),
    saints: z.array(z.unknown()).default([]),
    sanghs: z.array(sanghSchema).default([]),
  }),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

export const loginResponseSchema = snapshotSchema.extend({
  token: z.string().min(1),
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const credentialsSchema = z.object({
  mobile: z.string().regex(/^\d{10}$/, 'Enter a 10-digit mobile number.'),
  password: z.string().min(1, 'Enter your password.').max(128, 'That password is too long.'),
});
export type Credentials = z.infer<typeof credentialsSchema>;
