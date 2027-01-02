"use client";

import { useT } from "@/lib/i18n";
import { ChoosePassword } from "@/modules/platform/choosePassword";

/** Where someone invited, administrator or staff, chooses a password. */
const InvitationPage = () => {
  const t = useT();
  return <ChoosePassword heading={t("auth.chooseYourPassword")} path="invitations/accept" />;
};

export default InvitationPage;
