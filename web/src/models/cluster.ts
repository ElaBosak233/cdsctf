import type { InstanceState } from "@/models/instance";

export type ClusterNode = {
  name: string;
  roles: string[];
  ready: boolean | null;
  architecture: string | null;
  os_image: string | null;
  container_runtime: string | null;
  kubelet_version: string | null;
  allocatable_cpu: string | null;
  allocatable_memory: string | null;
  active: number | null;
  abnormal: number | null;
};

export type ClusterOverview = {
  namespace: string;
  connected: boolean;
  version: string | null;
  nodes_status: "available" | "forbidden" | "unavailable";
  nodes: ClusterNode[];
  instances: Record<InstanceState | "active" | "unscheduled", number> | null;
};
