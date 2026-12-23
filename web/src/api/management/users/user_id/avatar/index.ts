import type { UserAccountView } from "@/models/user";
import { uploadFile } from "@/utils/file";
import { api } from "@/utils/query";

export function uploadAdminUserAvatar(
  userId: number,
  file: File,
  onProgress: (percent: number) => void
) {
  return uploadFile<{ user: UserAccountView }>(
    `/api/management/users/${userId}/avatar`,
    [file],
    ({ percent }) => onProgress(percent)
  );
}

export function deleteAdminUserAvatar(userId: number) {
  return api
    .delete(`management/users/${userId}/avatar`)
    .json<{ user: UserAccountView }>();
}
