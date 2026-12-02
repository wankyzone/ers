import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from "react";

import type {
  AuthChangeEvent,
  Session,
  User,
} from "@supabase/supabase-js";

import { AuthContext } from "../context/AuthContext";

import { supabase } from "@ers/auth";
import {
  getRunnerApplicationStatus,
  setApiAuthToken,
  type RunnerApplicationStatus,
} from "../services/api";

interface Props {
  children: ReactNode;
}

export default function AuthProvider({
  children,
}: Props) {
const [user, setUser] =
    useState<User | null>(null);

const [session, setSession] =
    useState<Session | null>(null);

const [accessToken, setAccessToken] =
    useState<string | null>(null);

const [loading, setLoading] =
    useState(true);

const [runnerApplicationStatus, setRunnerApplicationStatus] =
    useState<RunnerApplicationStatus | null>(null);

const [runnerApplicationStatusLoading, setRunnerApplicationStatusLoading] =
    useState(false);

const statusRequestId = useRef(0);

useEffect(() => {

    async function restoreSession() {

        const {
            data
        } = await supabase.auth.getSession();

        const currentSession = data.session;

        setSession(currentSession);

        setAccessToken(currentSession?.access_token ?? null);
        setApiAuthToken(currentSession?.access_token ?? null);

        setUser(currentSession?.user ?? null);

        setLoading(false);

    }

    restoreSession();

}, []);

useEffect(() => {

    const {
        data: listener,
    } = supabase.auth.onAuthStateChange(
        (_event: AuthChangeEvent, session: Session | null) => {

            setSession(session);

            setAccessToken(session?.access_token ?? null);
            setApiAuthToken(session?.access_token ?? null);

            setUser(session?.user ?? null);

        }
    );

    return () => {

        listener.subscription.unsubscribe();

    };

}, []);

const refreshRunnerApplicationStatus = useCallback(async () => {
    if (!accessToken) {
        setRunnerApplicationStatus(null);
        setRunnerApplicationStatusLoading(false);
        return null;
    }

    const requestId = ++statusRequestId.current;
    setRunnerApplicationStatusLoading(true);

    try {
        const status = await getRunnerApplicationStatus();
        if (requestId === statusRequestId.current) {
            setRunnerApplicationStatus(status);
        }
        return status;
    } catch (error) {
        if (requestId === statusRequestId.current) {
            setRunnerApplicationStatus(null);
        }
        throw error;
    } finally {
        if (requestId === statusRequestId.current) {
            setRunnerApplicationStatusLoading(false);
        }
    }
}, [accessToken]);

useEffect(() => {
    if (!accessToken) {
        statusRequestId.current += 1;
        setRunnerApplicationStatus(null);
        setRunnerApplicationStatusLoading(false);
        return;
    }

    void refreshRunnerApplicationStatus().catch((error: unknown) => {
        console.error("Unable to load runner application status:", error);
    });
}, [accessToken, refreshRunnerApplicationStatus]);

async function signIn(
    email: string,
    password: string
) {

    const { error } =
        await supabase.auth.signInWithPassword({

            email,

            password,

        });

    if (error) throw error;

}

async function signUp(

    email: string,

    password: string,

    requestedRole: "client" | "runner" = "client",

) {

    const { error } =
        await supabase.auth.signUp({

            email,

            password,

            options: {
                data: {
                    requested_role: requestedRole,
                },
            },

        });

    if (error) throw error;

}

async function signOut() {

    const { error } =
        await supabase.auth.signOut();

    if (error) throw error;

}

const value = useMemo(() => ({

    user,

    session,

    accessToken,

    loading,

    runnerApplicationStatus,

    runnerApplicationStatusLoading,

    refreshRunnerApplicationStatus,

    signIn,

    signUp,

    signOut,

}), [

    user,

    session,

    accessToken,

    loading,

    runnerApplicationStatus,

    runnerApplicationStatusLoading,

    refreshRunnerApplicationStatus,

]);

return (

<AuthContext.Provider value={value}>

    {children}

</AuthContext.Provider>

);
}
