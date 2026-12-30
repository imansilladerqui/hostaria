import { useEffect, useState } from "react";

type Discarded = Record<string, string>;

const storageKey = (hotelId: string) => `hostaria_discarded_${hotelId}`;

const readDiscarded = (hotelId: string): Discarded => {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey(hotelId)) ?? "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
};

/**
 * Capa 2 · las propuestas descartadas, recordadas en este navegador y por hotel. Se guarda la
 * huella de lo que proponía: mientras los datos sigan igual no vuelve a salir; si cambian,
 * es otra propuesta y sale. Se lee tras montar, para que servidor y navegador coincidan.
 */
export const useDiscardedProposals = (hotelId: string | undefined) => {
  const [discarded, setDiscarded] = useState<Discarded>({});
  useEffect(() => setDiscarded(hotelId ? readDiscarded(hotelId) : {}), [hotelId]);
  return {
    isDiscarded: (id: string, fingerprint: string) => discarded[id] === fingerprint,
    discard: (id: string, fingerprint: string) => {
      if (!hotelId) return;
      const next = { ...readDiscarded(hotelId), [id]: fingerprint };
      setDiscarded(next);
      window.localStorage.setItem(storageKey(hotelId), JSON.stringify(next));
    },
  };
};
