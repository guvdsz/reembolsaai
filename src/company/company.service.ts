import { Injectable } from "@nestjs/common";
import { Problem } from "../common/filters/problem.filter.js";
import { Prisma } from "../prisma/generated/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { CreateCompanyDto, UpdateCompanyDto } from "./dto/company.dto.js";

const companySelect = {
  id: true,
  name: true,
  email: true,
} satisfies Prisma.CompanySelect;

export interface CompanyResponse {
  id: string;
  name: string;
  email: string;
}

@Injectable()
export class CompanyService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateCompanyDto): Promise<CompanyResponse> {
    return this.withEmailConflict(() =>
      this.prisma.company.create({
        data: input,
        select: companySelect,
      }),
    );
  }

  findAll(): Promise<CompanyResponse[]> {
    return this.prisma.company.findMany({
      where: { deletedAt: null },
      select: companySelect,
      orderBy: { name: "asc" },
    });
  }

  async findOne(id: string): Promise<CompanyResponse> {
    const company = await this.prisma.company.findFirst({
      where: { id, deletedAt: null },
      select: companySelect,
    });

    if (!company) throw this.notFound();
    return company;
  }

  async update(id: string, input: UpdateCompanyDto): Promise<CompanyResponse> {
    const [company] = await this.withEmailConflict(() =>
      this.prisma.company.updateManyAndReturn({
        where: { id, deletedAt: null },
        data: input,
        select: companySelect,
      }),
    );

    if (!company) throw this.notFound();
    return company;
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.company.updateMany({
        where: { id, deletedAt: null },
        data: { deletedAt: new Date() },
      });

      if (result.count === 0) return false;

      await transaction.user.updateMany({
        where: { companyId: id },
        data: { tokenVersion: { increment: 1 } },
      });
      return true;
    });

    if (!deleted) throw this.notFound();
  }

  private async withEmailConflict<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new Problem(
          "email-taken",
          "Já existe uma empresa cadastrada com este e-mail.",
        );
      }
      throw error;
    }
  }

  private notFound() {
    return new Problem("not-found", "Empresa não encontrada.");
  }
}
