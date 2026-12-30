import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/**
 * El hotel activo vive en la sesión, y la sesión es la misma en todas las pestañas. Si en una
 * pestaña cambias de hotel, las demás seguirían pintando datos del hotel anterior mientras sus
 * peticiones ya devuelven los del nuevo. Para que nunca se mezclen, la pestaña que cambia lo
 * anuncia y las demás vuelven a empezar desde el Resumen.
 */
const CHANNEL = "hostaria-session";

export const announceHotelChange = () => {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage("hotel-changed");
  channel.close();
};

export const useSessionSync = () => {
  const client = useQueryClient();
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = () => {
      client.clear();
      window.location.assign("/resumen");
    };
    return () => channel.close();
  }, [client]);
};
