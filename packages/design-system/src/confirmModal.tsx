import type { FormEvent, ReactNode } from "react";
import { Button } from "./button.js";
import { useT } from "./language.js";
import { Modal } from "./modal.js";

/** Asks before an action is done. Render it while the question is open. */
export const ConfirmModal = ({
  title,
  description,
  confirm,
  tone = "danger",
  busy,
  error,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** The label of the button that does it: a verb. */
  confirm: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  error?: string;
  /** Gets what was typed in the fields passed as children. */
  onConfirm: (fields: Record<string, FormDataEntryValue>) => void;
  onClose: () => void;
  children?: ReactNode;
}) => {
  const t = useT();
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields: Record<string, FormDataEntryValue> = {};
    new FormData(event.currentTarget).forEach((value, name) => {
      fields[name] = value;
    });
    onConfirm(fields);
  };
  return (
    <Modal title={title} description={description} error={error} onClose={onClose}>
      <form onSubmit={send} className="flex flex-col gap-group">
        {children}
        <div className="mt-item flex flex-wrap justify-end gap-near">
          <Button onClick={onClose}>{t("ds.goBack")}</Button>
          <Button type="submit" variant={tone} busy={busy}>
            {confirm}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
