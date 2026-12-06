import { z } from 'zod';

export const registerDtoSchema = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(128),
});

export type RegisterDto = z.infer<typeof registerDtoSchema>;
