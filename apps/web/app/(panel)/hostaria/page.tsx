import { HostariaView } from "@/features/ai/components/hostariaView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.hostaria");

/** ?q= trae la duda escrita desde una tarjeta de propuesta. */
const HostariaPage = async (props: PageProps<"/hostaria">) => {
  const { q } = await props.searchParams;
  return <HostariaView question={typeof q === "string" ? q.slice(0, 1000) : null} />;
};

export default HostariaPage;
