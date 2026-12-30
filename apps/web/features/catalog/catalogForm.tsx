"use client";

import type { FormEvent, ReactNode } from "react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Overlay } from "@/components/ui/overlay";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 3 · el panel lateral de alta y edición que comparten los catálogos. */
export const CatalogForm = ({
  editor,
  title,
  children,
}: {
  editor: {
    isOpen: boolean;
    isNew: boolean;
    submit: () => boolean;
    submitting: boolean;
    close: () => void;
  };
  title: { create: string; edit: string };
  children: ReactNode;
}) => {
  const formRef = useRef<HTMLFormElement>(null);
  const { t } = useTranslation();
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!editor.submit()) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
    }
  };
  const id = `form-${title.create.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <Overlay
      open={editor.isOpen}
      onClose={editor.close}
      title={editor.isNew ? title.create : title.edit}
      footer={
        <div className="flex gap-2">
          <Button onClick={editor.close}>{t("common.cancel")}</Button>
          <Button
            type="submit"
            form={id}
            variant="primary"
            className="ml-auto"
            disabled={editor.submitting}
          >
            {editor.submitting
              ? t("common.saving")
              : editor.isNew
                ? t("common.create")
                : t("common.saveChanges")}
          </Button>
        </div>
      }
    >
      <form id={id} ref={formRef} onSubmit={onSubmit} noValidate className="grid grid-cols-2 gap-4">
        {children}
        {/* Enter en cualquier campo guarda, como en cualquier formulario. */}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Overlay>
  );
};

/** Acciones de una fila: editar y borrar. Solo las ve quien puede cambiar el catálogo. */
export const RowActions = ({
  label,
  onEdit,
  onRemove,
}: {
  label: string;
  onEdit: () => void;
  onRemove: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <span className="flex justify-end gap-1">
      <Button
        variant="ghost"
        className="h-9 px-3"
        onClick={onEdit}
        aria-label={t("common.editItem", { label })}
      >
        {t("common.edit")}
      </Button>
      <Button
        variant="ghost"
        className="h-9 px-3 text-danger hover:bg-danger-tint"
        onClick={onRemove}
        aria-label={t("common.deleteItem", { label })}
      >
        {t("common.delete")}
      </Button>
    </span>
  );
};
