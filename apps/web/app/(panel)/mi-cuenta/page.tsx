import { AccountView } from "@/features/account/components/accountView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.account");

const AccountPage = () => <AccountView />;

export default AccountPage;
