"use client";

import { ChoosePassword } from "@/modules/platform/choosePassword";

/** Where an invited administrator chooses a password. */
const InvitationPage = () => (
  <ChoosePassword heading="Choose your password" path="invitations/accept" />
);

export default InvitationPage;
