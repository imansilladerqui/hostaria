import { startAuthentication } from "@simplewebauthn/browser";
import { api } from "@/lib/api";

/** Asks for the fingerprint and returns what the server needs to check it. */
export const confirmWithPasskey = async () => {
  const optionsJSON = await api<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
    "factors/confirm/options",
    "POST",
  );
  return { assertion: await startAuthentication({ optionsJSON }) };
};
