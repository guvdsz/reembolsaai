import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { Roles } from "../common/decorators/roles.decorator.js";
import { Role } from "../prisma/generated/enums.js";
import {
  createCompanyDtoSchema,
  type CreateCompanyDto,
  updateCompanyDtoSchema,
  type UpdateCompanyDto,
} from "./dto/company.dto.js";
import { CompanyService } from "./company.service.js";

@ApiTags("Empresas")
@Controller("companies")
@Roles([Role.ADMINISTRADOR])
export class CompanyController {
  constructor(private readonly companies: CompanyService) {}

  @Post()
  create(@Body({ schema: createCompanyDtoSchema }) input: CreateCompanyDto) {
    return this.companies.create(input);
  }

  @Get()
  findAll() {
    return this.companies.findAll();
  }

  @Get(":companyId")
  findOne(@Param("companyId", { schema: z.uuid() }) companyId: string) {
    return this.companies.findOne(companyId);
  }

  @Patch(":companyId")
  update(
    @Param("companyId", { schema: z.uuid() }) companyId: string,
    @Body({ schema: updateCompanyDtoSchema }) input: UpdateCompanyDto,
  ) {
    return this.companies.update(companyId, input);
  }

  @Delete(":companyId")
  @HttpCode(204)
  remove(@Param("companyId", { schema: z.uuid() }) companyId: string) {
    return this.companies.remove(companyId);
  }
}
