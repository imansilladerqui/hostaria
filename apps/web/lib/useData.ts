"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "./api";
import { say } from "./say";

const toLogin = () => {
  const next = encodeURIComponent(window.location.pathname);
  window.location.assign(`/login?next=${next}`);
};

/** Reads from the API and, without a session, goes to the sign-in screen. */
export const useData = <T>(path: string) => {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();

  const reload = useCallback(async () => {
    try {
      setData(await api<T>(path));
      setError(undefined);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) return toLogin();
      // Nothing else opens until the passkey is added, which is done there.
      const mustAdd = cause instanceof ApiError && cause.code === "secondFactorRequired";
      if (mustAdd && window.location.pathname !== "/account") {
        return window.location.assign("/account");
      }
      setError(cause instanceof Error ? cause.message : say("common.somethingWentWrong"));
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload };
};
