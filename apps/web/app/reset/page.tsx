"use client";

import { ChoosePassword } from "@/modules/platform/choosePassword";

/** Where the link in the "forgot password" email lands. */
const ResetPage = () => <ChoosePassword heading="Choose a new password" path="password/reset" />;

export default ResetPage;
