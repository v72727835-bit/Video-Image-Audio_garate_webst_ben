import { PromptStudio } from "@/components/dashboard/PromptStudio";

export default function ImagePage() {
  return (
    <PromptStudio
      kind="image"
      title="Text to Image"
      description="Generate one image by default, or choose up to four variations per run."
    />
  );
}
