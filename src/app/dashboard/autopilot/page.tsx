import { StudioComingSoon } from "@/components/dashboard/StudioComingSoon";
import { Rocket } from "lucide-react";
export default function AutopilotPage() {
  return (
    <StudioComingSoon
      title="Marketing Autopilot"
      description="Content calendar, competitor insights, social publishing and analytics."
      Icon={Rocket}
      bullets={[
        "Planned for a later phase (Phase 3).",
        "Connected social accounts and approved actions only.",
        "SEO and performance analytics.",
      ]}
    />
  );
}
