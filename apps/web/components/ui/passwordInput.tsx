"use client";

import { Eye, EyeOff } from "lucide-react";
import { type InputHTMLAttributes, useState } from "react";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { Input } from "./input";

/**
 * Un campo de contraseña con el ojo para ver lo escrito. Recibe las mismas props que `Input`
 * (también el id y el aria-* que pone `Field`) y se las pasa al input de dentro.
 */
export const PasswordInput = ({
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) => {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className={cn("pr-11", className)} />
      <button
        type="button"
        onClick={() => setVisible((shown) => !shown)}
        aria-pressed={visible}
        aria-label={t(visible ? "common.hidePassword" : "common.showPassword")}
        className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-control text-muted hover:text-ink"
      >
        {visible ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
      </button>
    </div>
  );
};
