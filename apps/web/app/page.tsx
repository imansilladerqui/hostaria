import { LandingPage, landingMetadata } from "@/features/landing/landingPage";

export const generateMetadata = () => landingMetadata("es");

const Home = () => <LandingPage locale="es" />;

export default Home;
