import {
  createContext,
  useContext,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import type { RunnerApplicationStatus } from "../services/api";

export interface AuthContextType {
  user: User | null;
  session: Session | null;
  accessToken: string | null;
  loading: boolean;
  runnerApplicationStatus: RunnerApplicationStatus | null;
  runnerApplicationStatusLoading: boolean;
  refreshRunnerApplicationStatus: () => Promise<RunnerApplicationStatus | null>;

  signIn: (email: string, password: string) => Promise<void>;

  signUp: (
    email: string,
    password: string,
    requestedRole?: "client" | "runner"
  ) => Promise<void>;

  signOut: () => Promise<void>;
}

export const AuthContext =
  createContext<AuthContextType | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used inside AuthProvider"
    );
  }

  return context;
}

export { default as AuthProvider } from "../providers/AuthProvider";
