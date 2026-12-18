import { useQuery } from "@tanstack/react-query";
import type {
  ClusterAccess,
  ClusterOverview,
  NetworkPolicy,
  NetworkSettings,
} from "@/models/cluster";
import { api } from "@/utils/query";

export function getClusterOverview() {
  return api.get("management/cluster").json<ClusterOverview>();
}

export function useClusterOverview(enabled = true) {
  return useQuery({
    queryKey: ["admin", "cluster"],
    queryFn: getClusterOverview,
    enabled,
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: false,
    meta: { suppressErrorToast: true },
  });
}

const accessPath = "management/cluster/access";
export const clusterAccessQueryKey = ["admin", "cluster", "access"] as const;

export function getClusterAccess() {
  return api.get(accessPath).json<ClusterAccess>();
}

export function updateClusterAccess(request: {
  traffic: ClusterAccess["traffic"];
  public_entry?: string;
}) {
  return api.patch(accessPath, { json: request }).json<ClusterAccess>();
}

export function useClusterAccess() {
  return useQuery({
    queryKey: clusterAccessQueryKey,
    queryFn: getClusterAccess,
  });
}

const networkPath = "management/cluster/network";

export function getNetworkPolicy() {
  return api.get(networkPath, { timeout: 20_000 }).json<NetworkPolicy>();
}

export function updateNetworkPolicy(settings: NetworkSettings) {
  return api
    .patch(networkPath, { json: settings, timeout: 20_000 })
    .json<NetworkPolicy>();
}

export function syncNetworkPolicy() {
  return api
    .post(`${networkPath}/sync`, { timeout: 20_000 })
    .json<NetworkPolicy>();
}
