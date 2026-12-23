import type { Timestamp } from "@/types";

export type RecordHistoryData = {
  created_at: Timestamp;
  created_by: number | null;
  created_by_name: string | null;
  created_by_avatar_hash: string | null;
  updated_at: Timestamp;
  updated_by: number | null;
  updated_by_name: string | null;
  updated_by_avatar_hash: string | null;
};
