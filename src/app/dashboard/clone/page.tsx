import { StudioComingSoon } from "@/components/dashboard/StudioComingSoon";
import { Users } from "lucide-react";
export default function ClonePage() {
  return (
    <StudioComingSoon
      title="AI Clone Studio"
      description="Clone a voice with explicit consent, and revoke it any time."
      Icon={Users}
      bullets={[
        "Record or upload voice samples with a signed consent step.",
        "Use the cloned voice in narration and talking videos.",
        "Full revocation and an audit trail.",
      ]}
    />
  );
}
