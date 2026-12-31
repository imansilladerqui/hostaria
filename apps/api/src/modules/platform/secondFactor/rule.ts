import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { AdminsService } from "../admins.service.js";
import { FactorsService } from "./factors.service.js";

/** A second factor is compulsory for administrators: a password alone does not run the platform. */
@Injectable()
export class SecondFactorRule {
  /** No setting turns this off. Only tests about other things do, in their own process. */
  enforced = true;

  constructor(
    private readonly admins: AdminsService,
    private readonly factors: FactorsService,
  ) {}

  async missing(userId: string) {
    if (!this.enforced || !(await this.admins.isAdmin(userId))) return false;
    return (await this.factors.kindsOf(userId)).length === 0;
  }

  async assertMet(userId: string) {
    if (await this.missing(userId)) {
      throw new HttpException(
        { code: "secondFactorRequired", message: "Add a passkey to keep using your account" },
        HttpStatus.FORBIDDEN,
      );
    }
  }

  /** Before taking factors away: `left` is how many the person would still have. */
  async assertMayKeep(userId: string, left: number) {
    if (left === 0 && this.enforced && (await this.admins.isAdmin(userId))) {
      throw new HttpException(
        {
          code: "secondFactorCompulsory",
          message: "Administrators cannot turn two-step verification off",
        },
        HttpStatus.CONFLICT,
      );
    }
  }
}
