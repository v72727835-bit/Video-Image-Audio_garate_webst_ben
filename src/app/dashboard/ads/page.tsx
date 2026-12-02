import { StudioComingSoon } from "@/components/dashboard/StudioComingSoon";
import { Megaphone } from "lucide-react";
export default function AdsPage() {
  return (
    <StudioComingSoon
      title="Ad Campaign Studio"
      description="Turn a product and a goal into a ready ad package."
      Icon={Megaphone}
      bullets={[
        "Campaign goal, audience and budget.",
        "AI hooks, scripts, video and image variations.",
        "Review and approve before anything is published.",
      ]}
    />
  );
}
