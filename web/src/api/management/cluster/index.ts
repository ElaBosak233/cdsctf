import { useQuery } from "@tanstack/react-query";
import { getConfigs } from "@/api/management/configs";
import type { ClusterOverview } from "@/models/cluster";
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

export function useClusterConfig(enabled = true) {
  return useQuery({
    queryKey: ["admin", "config"],
    queryFn: getConfigs,
    enabled,
    select: ({ config }) => config.cluster,
  });
}
