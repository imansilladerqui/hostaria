import {
  type Invoice,
  type InvoiceListQuery,
  type InvoiceSummary,
  type IssueInvoiceInput,
  invoiceListQuerySchema,
  issueInvoiceSchema,
  type RectifyInvoiceInput,
  type ReservationInvoices,
  rectifyInvoiceSchema,
} from "@hostaria/shared";
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from "@nestjs/common";
import { CurrentSession, Roles, Support } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { invoicesCsv } from "./invoiceCsv.js";
import { invoicePdf } from "./invoicePdf.js";
import { InvoicesService } from "./invoices.service.js";

/**
 * Facturar: dirección y recepción (se factura al hacer el check-out). Rectificar: solo
 * dirección, porque anula un documento fiscal. Limpieza no ve importes.
 */
@Controller()
@Roles("owner", "reception")
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get("invoices")
  list(
    @CurrentSession() session: SessionContext,
    @Query(new ZodValidationPipe(invoiceListQuerySchema)) query: InvoiceListQuery,
  ): Promise<InvoiceSummary[]> {
    return this.invoices.list(session.hotel.id, query.from, query.to);
  }

  /** El libro de facturas emitidas del periodo, en CSV para la gestoría. */
  @Support("blocked")
  @Get("invoices/export")
  async export(
    @CurrentSession() session: SessionContext,
    @Query(new ZodValidationPipe(invoiceListQuerySchema)) query: InvoiceListQuery,
  ): Promise<StreamableFile> {
    const entries = await this.invoices.withLines(session.hotel.id, query.from, query.to);
    return new StreamableFile(Buffer.from(invoicesCsv(entries), "utf8"), {
      type: "text/csv; charset=utf-8",
      disposition: `attachment; filename="facturas-${query.from}-${query.to}.csv"`,
    });
  }

  @Get("invoices/:id")
  get(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<Invoice> {
    return this.invoices.get(session.hotel.id, id);
  }

  @Support("blocked")
  @Get("invoices/:id/pdf")
  async pdf(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    const invoice = await this.invoices.get(session.hotel.id, id);
    return new StreamableFile(await invoicePdf(invoice), {
      type: "application/pdf",
      disposition: `inline; filename="${invoice.code}.pdf"`,
    });
  }

  @Post("invoices/:id/rectify")
  @Roles("owner")
  rectify(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(rectifyInvoiceSchema)) body: RectifyInvoiceInput,
  ): Promise<Invoice> {
    return this.invoices.rectify(session.hotel.id, session.user.id, id, body);
  }

  @Get("reservations/:id/invoices")
  forReservation(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ReservationInvoices> {
    return this.invoices.forReservation(session.hotel.id, id);
  }

  @Post("reservations/:id/invoices")
  issue(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(issueInvoiceSchema)) body: IssueInvoiceInput,
  ): Promise<Invoice> {
    return this.invoices.issue(session.hotel.id, session.user.id, id, body);
  }
}
