import { StudioComingSoon } from "@/components/dashboard/StudioComingSoon";
import { UserSquare2 } from "lucide-react";
export default function ActorPage() {
  return (
    <StudioComingSoon
      title="AI Actor Studio"
      description="Talking avatars and presenters with voice and lip-sync."
      Icon={UserSquare2}
      bullets={[
        "Choose a presenter avatar, write the script, pick a voice.",
        "Lip-synced talking video via the ElevenLabs video API.",
        "Scene, language and output controls.",
      ]}
    />
  );
}
