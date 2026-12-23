import type { QueryClient } from "@tanstack/react-query";
import type { Bulletin, BulletinPage } from "@/models/bulletin";
import { api, toSearchParams } from "@/utils/query";

export interface AdminBulletinFilters {
  page: number;
  size: number;
  q?: string;
  published?: boolean;
}

export type CreateBulletinRequest = Pick<Bulletin, "title" | "content"> &
  Partial<Pick<Bulletin, "cover_hash">>;

const path = "management/bulletins";

export function getAdminBulletins(filters: AdminBulletinFilters) {
  return api
    .get(path, { searchParams: toSearchParams(filters), cache: "no-store" })
    .json<BulletinPage>();
}

export function createBulletin(json: CreateBulletinRequest) {
  return api.post(path, { json }).json<{ bulletin: Bulletin }>();
}

export async function invalidateBulletins(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["admin_bulletins"] }),
    client.invalidateQueries({ queryKey: ["bulletins"] }),
  ]);
}
