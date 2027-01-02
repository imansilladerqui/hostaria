"use client";

import { useT } from "@/lib/i18n";
import { ChoosePassword } from "@/modules/platform/choosePassword";

/** Where the link in the "forgot password" email lands. */
const ResetPage = () => {
  const t = useT();
  return <ChoosePassword heading={t("auth.chooseANewPassword")} path="password/reset" />;
};

export default ResetPage;
