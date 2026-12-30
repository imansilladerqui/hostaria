import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlatformView } from "@/features/platform/components/platformView";
import { sectionBySlug } from "@/features/platform/sections";
import { getTranslator } from "@/lib/locale";

type Props = PageProps<"/plataforma/[section]">;

export const generateMetadata = async (props: Props): Promise<Metadata> => {
  const section = sectionBySlug((await props.params).section);
  const t = await getTranslator();
  return { title: section ? t(`platform.tab.${section.key}`) : t("title.platform") };
};

const PlatformSectionPage = async (props: Props) => {
  const section = sectionBySlug((await props.params).section);
  if (!section) notFound();
  return <PlatformView tab={section.key} />;
};

export default PlatformSectionPage;
