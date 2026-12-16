import { useQuery } from "@tanstack/react-query";
import { accountEmailsQuery } from "@/api/users/me/emails";
import { emailGrantEnabled } from "@/models/user";
import { useAuthStore } from "@/storages/auth";
import { useConfigStore } from "@/storages/config";

export function useEmailGrant(check = true) {
  const { status, user } = useAuthStore();
  const config = useConfigStore((state) => state.config);
  const enabled =
    check && status === "authenticated" && emailGrantEnabled(user, config);
  const { data, isLoading } = useQuery({
    ...accountEmailsQuery(user?.id),
    enabled,
  });
  return {
    canVerify: enabled && data?.every((email) => !email.verified),
    isLoading,
  };
}
