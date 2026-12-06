import { useMutation, useQuery } from "@tanstack/react-query";

import { apiGet, apiPost } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import type { Role, User } from "@/lib/types";

const SESSION_KEY = "ert_mock_user";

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

function loadStoredUser(): User | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as User;
    return parsed;
  } catch {
    return null;
  }
}

export function useMe() {
  const stored = loadStoredUser();
  const query = useQuery({
    queryKey: ["me"],
    queryFn: () => apiGet<User>("/auth/me"),
    initialData: stored,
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
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } catch {
    // localStorage may be unavailable; in-memory state still works.
  }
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
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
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
