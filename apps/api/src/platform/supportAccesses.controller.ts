import type { SupportAccess } from "@hostaria/shared";
import { Controller, Get } from "@nestjs/common";
import { Roles, Support } from "../auth/decorators.js";
import { SupportService } from "./support.service.js";

/** Los accesos de soporte a este hotel. Los ve dirección en Ajustes: nada pasa a escondidas. */
@Controller("support-accesses")
@Roles("owner")
@Support("config")
export class SupportAccessesController {
  constructor(private readonly support: SupportService) {}

  @Get()
  list(): Promise<SupportAccess[]> {
    return this.support.list();
  }
}
