import type { RecordHistoryData } from "@/models/record-history";
import type { Timestamp } from "@/types";

type BulletinMetadata = RecordHistoryData & {
  id: number;
  title: string;
  cover_hash: string | null;
  published: boolean;
  pinned_at: Timestamp | null;
};

export type BulletinSummary = BulletinMetadata & { excerpt: string };
export type Bulletin = BulletinMetadata & { content: string };
export type BulletinPage = { bulletins: BulletinSummary[]; total: number };
