import { MyHotelsView } from "@/features/myHotels/components/myHotelsView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.myHotels");

const MyHotelsPage = () => <MyHotelsView />;

export default MyHotelsPage;
