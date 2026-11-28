import { redirect } from "next/navigation";

// The storyboard now lives inside real Projects (script → scenes → MP4).
export default function StoryboardRedirect() {
  redirect("/dashboard/projects");
}
