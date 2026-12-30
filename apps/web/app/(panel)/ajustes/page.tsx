import { SettingsView } from "@/features/settings/components/settingsView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.settings");

const SettingsPage = () => <SettingsView />;

export default SettingsPage;
