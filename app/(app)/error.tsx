"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { toUserError } from "@/lib/userError";

/**
 * Error boundary for every signed-in screen. Convex's useQuery throws on
 * errors, so a failed query lands here instead of a blank screen.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const { message } = toUserError(error);
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <h1 className="text-xl font-semibold">We couldn&apos;t load this page</h1>
      <p className="text-sm text-muted">{message}</p>
      <Button onClick={retry}>Try again</Button>
    </div>
  );
}
