import "dotenv/config";
import { randomBytes } from "node:crypto";
import * as argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Role } from "../src/prisma/generated/client.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL must be set to seed reimbursement categories");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const categories = [
  { code: "REFEICOES", name: "Refeições" },
  { code: "TRANSPORTE", name: "Transporte" },
  { code: "HOSPEDAGEM", name: "Hospedagem" },
  { code: "SUPRIMENTOS", name: "Suprimentos" },
  { code: "OUTROS", name: "Outros" },
] as const;

const seedPassword = "Seed123!";

const configuredSystemPassword = process.env.SEED_SYSTEM_PASSWORD?.trim();
const systemPassword =
  configuredSystemPassword || randomBytes(18).toString("base64url");

const companies = [
  {
    name: "Acme",
    email: "contact@acme.test",
    users: [
      {
        name: "Alice Manager",
        email: "manager@acme.test",
        role: Role.GERENTE,
      },
      {
        name: "Charlie Employee",
        email: "employee@acme.test",
        role: Role.FUNCIONARIO,
      },
    ],
  },
  {
    name: "Globex",
    email: "contact@globex.test",
    users: [
      {
        name: "Bob Manager",
        email: "manager@globex.test",
        role: Role.GERENTE,
      },
      {
        name: "Diana Employee",
        email: "employee@globex.test",
        role: Role.FUNCIONARIO,
      },
    ],
  },
  {
    name: "ReembolsaAI System",
    email: "contact@system.reembolsaai.test",
    users: [
      {
        name: "SYSTEM",
        email: "system@reembolsaai.test",
        role: Role.ADMINISTRADOR,
      },
    ],
  },
] as const;

try {
  for (const category of categories) {
    await prisma.reimbursementCategory.upsert({
      where: { code: category.code },
      update: {},
      create: category,
    });
  }

  const developmentPasswordHash = await argon2.hash(seedPassword);
  const systemPasswordHash = await argon2.hash(systemPassword);

  for (const companySeed of companies) {
    const company = await prisma.company.upsert({
      where: { email: companySeed.email },
      update: { name: companySeed.name, deletedAt: null },
      create: {
        name: companySeed.name,
        email: companySeed.email,
      },
    });

    for (const userSeed of companySeed.users) {
      const passwordHash =
        userSeed.role === Role.ADMINISTRADOR
          ? systemPasswordHash
          : developmentPasswordHash;
      await prisma.user.upsert({
        where: { email: userSeed.email },
        update: {
          name: userSeed.name,
          passwordHash,
          role: userSeed.role,
          companyId: company.id,
          tokenVersion: 0,
        },
        create: {
          name: userSeed.name,
          email: userSeed.email,
          passwordHash,
          role: userSeed.role,
          companyId: company.id,
        },
      });
    }
  }

  if (!configuredSystemPassword) {
    console.log(
      `Generated password for system@reembolsaai.test: ${systemPassword}`,
    );
  }
} finally {
  await prisma.$disconnect();
}
