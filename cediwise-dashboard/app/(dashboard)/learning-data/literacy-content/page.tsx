import { listPublishedLiteracyContent } from "@/lib/actions/literacy-content";
import { LiteracyContentManager } from "./manager";

export default async function LiteracyContentPage() {
  const content = await listPublishedLiteracyContent();
  return <LiteracyContentManager quizzes={content.quizzes} glossary={content.glossary} />;
}
