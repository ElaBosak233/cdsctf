import type { BulletinPage } from "@/models/bulletin";
import { api, toSearchParams } from "@/utils/query";

export function getBulletins(filters: { page: number; size: number }) {
  return api
    .get("bulletins", {
      searchParams: toSearchParams(filters),
      cache: "no-store",
    })
    .json<BulletinPage>();
}
