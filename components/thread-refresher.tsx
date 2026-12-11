"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Keeps a conversation near real time by re-rendering the page on the server every few
 * seconds while the tab is visible. No socket or extra endpoint: the page itself is the
 * single place that checks who may read the thread.
 */
export function ThreadRefresher({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      // Skip while the tab is hidden, or while the person is typing a message.
      const typing = document.activeElement instanceof HTMLTextAreaElement && document.activeElement.value !== "";
      if (document.visibilityState === "visible" && !typing) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
