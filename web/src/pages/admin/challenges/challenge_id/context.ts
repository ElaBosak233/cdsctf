import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";

import type { ChallengeDetail } from "@/models/challenge";
import { useSharedStore } from "@/storages/shared";

export const Context = createContext<{
  challenge?: ChallengeDetail;
}>({});

export function challengeKey(id: number | undefined) {
  return ["admin", "challenge", id] as const;
}

export function useChallengeEditor() {
  const { challenge } = useContext(Context);
  const client = useQueryClient();
  if (!challenge) throw new Error("Challenge editor needs a loaded challenge");

  const key = challengeKey(challenge.id);
  function saved(update: Partial<ChallengeDetail>) {
    client.setQueryData<ChallengeDetail>(
      key,
      (prev) => prev && { ...prev, ...update }
    );
    useSharedStore.getState().setRefresh();
  }

  return { challenge, saved };
}
