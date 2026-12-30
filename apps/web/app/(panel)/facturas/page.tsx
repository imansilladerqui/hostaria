import { InvoicesView } from "@/features/invoices/components/invoicesView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.invoices");

const InvoicesPage = () => <InvoicesView />;

export default InvoicesPage;
