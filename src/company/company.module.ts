import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prsima.module.js";
import { CompanyController } from "./company.controller.js";
import { CompanyService } from "./company.service.js";

@Module({
  imports: [PrismaModule],
  controllers: [CompanyController],
  providers: [CompanyService],
})
export class CompanyModule {}
