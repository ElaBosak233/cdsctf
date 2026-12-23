import { createContext } from "react";

import type { GameDetail } from "@/models/game";

export const Context = createContext<{
  game?: GameDetail;
}>({});

export function gameKey(id: number | undefined) {
  return ["admin", "game", id] as const;
}
