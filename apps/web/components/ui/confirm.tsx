"use client";

import type { ReactNode } from "react";
import { useTranslation } from "@/lib/useTranslation";
import { Button } from "./button";
import { Overlay } from "./overlay";

/**
 * Confirmación de acciones que no se deshacen (borrar, cancelar una reserva).
 * El botón por defecto es el seguro: el foco entra en «Volver», no en la acción.
 */
export const Confirm = ({
  open,
  title,
  children,
  confirmLabel,
  pending,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <Overlay
      open={open}
      onClose={onClose}
      title={title}
      side="center"
      footer={
        <div className="flex gap-2">
          <Button data-autofocus onClick={onClose}>
            {t("common.back")}
          </Button>
          <Button variant="danger" className="ml-auto" disabled={pending} onClick={onConfirm}>
            {pending ? t("common.oneMoment") : confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="leading-relaxed text-subtle">{children}</div>
    </Overlay>
  );
};
