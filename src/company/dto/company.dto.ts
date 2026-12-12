import { z } from "zod";

const companyFields = {
  name: z.string().trim().min(1),
  email: z.string().trim().toLowerCase().pipe(z.email()),
};

export const createCompanyDtoSchema = z.strictObject(companyFields);
export type CreateCompanyDto = z.infer<typeof createCompanyDtoSchema>;

export const updateCompanyDtoSchema = z
  .strictObject(companyFields)
  .partial()
  .refine((company) => Object.keys(company).length > 0);
export type UpdateCompanyDto = z.infer<typeof updateCompanyDtoSchema>;
