import { useState } from "react";
import { useConfirmAiAction } from "./useAiQuery";

type Proposal = { id: string; calls: { secrets: string[]; grave: boolean }[] };

/**
 * Capa 2 · confirmar lo que propone la IA. Lo corriente (mover, asignar habitación, cambiar un
 * precio) se aplica con un clic en «Confirmar»: la tarjeta ya dice qué va a cambiar. Lo grave
 * (cancelar, borrar, dinero, equipo, claves: lo marca la API) pide además «¿seguro?». Si la
 * propuesta necesita una clave o una contraseña, se escribe en ese segundo paso: nunca pasa
 * por la IA ni se guarda en el chat.
 */
export const useTwoStepConfirm = () => {
  const confirm = useConfirmAiAction();
  const [armed, setArmed] = useState<string | null>(null);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const reset = () => {
    setArmed(null);
    setSecrets({});
  };

  const forProposal = (proposal: Proposal, onDone?: () => void) => {
    const names = [...new Set(proposal.calls.flatMap((call) => call.secrets))];
    const apply = () =>
      confirm.mutate(
        { id: proposal.id, secrets },
        {
          onSettled: () => {
            reset();
            onDone?.();
          },
        },
      );
    const grave = names.length > 0 || proposal.calls.some((call) => call.grave);
    return {
      armed: armed === proposal.id,
      fields: names.map((name) => ({
        name,
        value: secrets[name] ?? "",
        set: (value: string) => setSecrets((current) => ({ ...current, [name]: value })),
      })),
      ready: names.every((name) => secrets[name]?.trim()),
      arm: () => {
        if (!grave) return apply();
        setArmed(proposal.id);
        setSecrets({});
      },
      back: reset,
      apply,
    };
  };

  return { forProposal, pending: confirm.isPending };
};
