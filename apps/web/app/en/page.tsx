import { LandingPage, landingMetadata } from "@/features/landing/landingPage";

export const generateMetadata = () => landingMetadata("en");

const HomeEnglish = () => <LandingPage locale="en" />;

export default HomeEnglish;
