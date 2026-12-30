import { BadRequestException, type PipeTransform } from "@nestjs/common";
import { type ZodType, z } from "zod";

/**
 * Valida el body con el mismo esquema Zod que usa el frontend (paquete @hostaria/shared).
 * Si no pasa, 400 con el detalle por campo; si pasa, el controlador recibe el dato ya limpio.
 */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        code: "invalidData",
        message: "Datos inválidos",
        errors: z.flattenError(result.error),
        // Cada fallo con su código estable: el de un `refine` propio (params.code) o el de Zod.
        issues: result.error.issues.map((issue) => ({
          path: issue.path.join("."),
          ...(issue.code === "custom" ? issue.params : {}),
          code: issue.code === "custom" ? (issue.params?.code ?? "custom") : issue.code,
        })),
      });
    }
    return result.data;
  }
}
