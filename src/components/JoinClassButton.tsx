import { Video } from "lucide-react";
import { buttonClasses } from "@/components/ui/button-styles";

/**
 * "Join online class" button. Posts to /api/join, which records the join time and redirects
 * to the meeting. `back` is where errors are shown (for example "/en/teacher").
 */
export function JoinClassButton({ sessionId, back, label, full = true }: { sessionId: string; back: string; label: string; full?: boolean }) {
  return (
    <form action="/api/join" method="post">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="back" value={back} />
      <button type="submit" className={buttonClasses({ full, size: full ? "lg" : "md" })}>
        <Video className="size-5" aria-hidden="true" />
        {label}
      </button>
    </form>
  );
}
