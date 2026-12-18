import type { Instance } from "@/models/instance";
import { api } from "@/utils/query";

export type AdminInstance = Instance & {
  node_name?: string | null;
  user_name?: string | null;
  user_avatar_hash?: string | null;
  team_name?: string | null;
  team_avatar_hash?: string | null;
  challenge_title?: string | null;
  challenge_category?: number | null;
};

export function getAdminInstances() {
  return api.get("management/instances").json<{ instances: AdminInstance[] }>();
}

export function stopAdminInstance(id: string) {
  return api
    .post(`management/instances/${encodeURIComponent(id)}/stop`)
    .json<{ state: "stopping" }>();
}

export type CreateDebugInstanceRequest = {
  challenge_id?: number;
};

export async function createDebugInstance(request: CreateDebugInstanceRequest) {
  return api
    .post("management/instances", { json: request })
    .json<{ instance_id: string }>();
}
