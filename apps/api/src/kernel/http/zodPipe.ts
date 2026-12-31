import { HttpException, HttpStatus, type PipeTransform } from "@nestjs/common";
import type { z } from "zod";

export class ZodPipe<T extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      throw new HttpException(
        { code: "invalid", message: "Check the data you sent" },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return parsed.data;
  }
}
