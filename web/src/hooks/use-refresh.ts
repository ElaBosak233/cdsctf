import { useCallback, useEffect, useState } from "react";
import { useSharedStore } from "@/storages/shared";

export const useRefresh = () => {
  const [tick, setTick] = useState(0);
  const bump = useCallback(() => {
    setTick((t) => t + 1);
  }, []);
  return { tick, bump };
};

// Refetch the current record in place. A changing query key can unmount a
// dirty editor when a background refresh fails.
export function useSharedRefresh(
  refetch: () => Promise<unknown>,
  enabled: boolean
) {
  useEffect(() => {
    if (!enabled) return;
    return useSharedStore.subscribe((state, previous) => {
      if (state.refresh !== previous.refresh) void refetch();
    });
  }, [enabled, refetch]);
}
