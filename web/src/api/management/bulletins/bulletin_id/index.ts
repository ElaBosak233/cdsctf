import type { Bulletin } from "@/models/bulletin";
import { api } from "@/utils/query";
import type { CreateBulletinRequest } from "..";

export type UpdateBulletinRequest = Partial<CreateBulletinRequest> &
  Pick<Bulletin, "updated_at"> & { published?: boolean; pinned?: boolean };

export function getAdminBulletin(id: number) {
  return api
    .get(`management/bulletins/${id}`, { cache: "no-store" })
    .json<{ bulletin: Bulletin }>();
}

export function updateBulletin(id: number, json: UpdateBulletinRequest) {
  return api
    .patch(`management/bulletins/${id}`, { json })
    .json<{ bulletin: Bulletin }>();
}

export function deleteBulletin({
  id,
  updated_at,
}: Pick<Bulletin, "id" | "updated_at">) {
  return api.delete(`management/bulletins/${id}`, {
    searchParams: { updated_at },
  });
}

export const adminBulletinKey = (id: number) =>
  ["admin_bulletins", id] as const;
