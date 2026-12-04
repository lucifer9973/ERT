import { useMutation, useQuery } from "@tanstack/react-query";

import { apiGet, apiPost } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import type { Role, User } from "@/lib/types";

export function roleHome(role: Role): string {
  switch (role) {
    case "SYSTEM_ADMIN":
      return "/admin";
    case "IC_OPERATOR":
      return "/ic";
    case "TEAM_LEAD":
      return "/lead";
    case "RESPONDER":
      return "/responder";
    case "COMMAND_DISPLAY":
      return "/display";
  }
}

export function useMe() {
  const query = useQuery({
    queryKey: ["me"],
    queryFn: () => apiGet<User>("/auth/me"),
    retry: false,
    staleTime: 30_000,
  });
  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
  };
}

export function beginSession(user: User) {
  queryClient.clear();
  queryClient.setQueryData(["me"], user);
}

export function useLogin() {
  return useMutation({
    mutationFn: (body: { username: string; pin: string }) => apiPost<User>("/auth/login", body),
    onSuccess: (user) => beginSession(user),
  });
}

export async function endSession() {
  try {
    await apiPost("/auth/logout");
  } catch {
    // The cookie may already be gone; clearing local state is still correct.
  }
  queryClient.clear();
}

export async function switchPersona(username: string, pin: string): Promise<User> {
  try {
    await apiPost("/auth/logout");
  } catch {
    // Ignore a missing session before switching.
  }
  queryClient.clear();
  const user = await apiPost<User>("/auth/login", { username, pin });
  queryClient.setQueryData(["me"], user);
  return user;
}
