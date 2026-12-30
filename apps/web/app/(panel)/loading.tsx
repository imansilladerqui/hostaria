import { Loading } from "@/components/ui/loading";
import { getTranslator } from "@/lib/locale";

/** Lo que enseña Next mientras llega una pantalla del panel: solo la marca, centrada. */
const PanelLoading = async () => {
  const t = await getTranslator();
  return <Loading label={t("common.loading")} />;
};

export default PanelLoading;
