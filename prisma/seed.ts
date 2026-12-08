import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/prisma/generated/client.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL must be set to seed reimbursement categories");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const categories = [
  { code: "MEALS", name: "Meals" },
  { code: "TRANSPORT", name: "Transport" },
  { code: "LODGING", name: "Lodging" },
  { code: "SUPPLIES", name: "Supplies" },
  { code: "OTHER", name: "Other" },
] as const;

try {
  for (const category of categories) {
    await prisma.reimbursementCategory.upsert({
      where: { code: category.code },
      update: {},
      create: category,
    });
  }
} finally {
  await prisma.$disconnect();
}
