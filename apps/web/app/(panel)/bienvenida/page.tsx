import { OnboardingView } from "@/features/onboarding/components/onboardingView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.welcome");

const WelcomePage = () => <OnboardingView />;

export default WelcomePage;
