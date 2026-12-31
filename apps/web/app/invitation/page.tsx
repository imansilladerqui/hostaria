"use client";

import { ChoosePassword } from "@/modules/platform/choosePassword";

/** Where someone invited, administrator or staff, chooses a password. */
const InvitationPage = () => (
  <ChoosePassword heading="Choose your password" path="invitations/accept" />
);

export default InvitationPage;
