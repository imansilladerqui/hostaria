import { toast } from "@hostaria/design-system";
import { say } from "./say";

export const success = (text: string) => void toast.success(text);

/** What to say when an action did not happen. */
export const problem = (cause: unknown) => {
  if (!(cause instanceof Error)) return void toast.error(say("common.somethingWentWrong"));
  // Browsers name a cancelled or timed-out passkey prompt like this: nothing actually failed.
  if (cause.name === "NotAllowedError") return void toast(say("common.thePasskeyWasNotUsed"));
  toast.error(cause.message);
};
