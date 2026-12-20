import type { Bulletin } from "@/models/bulletin";
import { api } from "@/utils/query";

export function getBulletin(id: number) {
  return api
    .get(`bulletins/${id}`, { cache: "no-store" })
    .json<{ bulletin: Bulletin }>();
}
