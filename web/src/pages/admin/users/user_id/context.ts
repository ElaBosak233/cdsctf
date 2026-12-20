import { createContext } from "react";

import type { UserAccountView } from "@/models/user";

export const Context = createContext<{
  user?: UserAccountView;
}>({});

export function userKey(id: number | undefined) {
  return ["admin", "user", id] as const;
}
