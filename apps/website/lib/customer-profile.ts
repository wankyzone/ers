import type { SupabaseClient, User } from "@supabase/supabase-js";

export type CustomerProfile = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: string;
};

export function isCustomerRole(role: string | null | undefined) {
  return role === "client" || role === "runner";
}

export function isEmailVerified(
  user: Pick<User, "email_confirmed_at"> | null | undefined,
) {
  return Boolean(user?.email_confirmed_at);
}

export type AccountCapabilities = {
  customer: boolean;
  runner: boolean;
};

export type AccountAccessStatus =
  | "authenticated"
  | "invalid_authentication"
  | "email_not_verified"
  | "profile_missing"
  | "access_denied"
  | "capability_unavailable"
  | "service_unavailable";

export type Workspace = "customer" | "runner";

type AccountAccessResolution = {
  profile: CustomerProfile | null;
  capabilities: AccountCapabilities;
  runnerCapabilityUnavailable: boolean;
};

const NO_CAPABILITIES: AccountCapabilities = {
  customer: false,
  runner: false,
};

const INVALID_AUTH_CODES = new Set([
  "bad_jwt",
  "invalid_jwt",
  "session_expired",
  "session_not_found",
  "token_expired",
  "user_not_found",
]);
const INVALID_AUTH_NAMES = new Set([
  "AuthInvalidJwtError",
  "AuthSessionMissingError",
]);

export function isInvalidAuthenticationError(
  error: { code?: string; name?: string; status?: number } | null | undefined,
) {
  return Boolean(
    error &&
      (error.status === 401 ||
        INVALID_AUTH_CODES.has(String(error.code)) ||
        INVALID_AUTH_NAMES.has(String(error.name))),
  );
}

export async function getCustomerProfile(
  supabase: SupabaseClient,
  user: User,
) {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw new Error("Unable to retrieve customer profile.");
  return profile as CustomerProfile | null;
}

export async function getAccountAccess(
  supabase: SupabaseClient,
  user: User,
): Promise<AccountAccessResolution> {
  const profile = await getCustomerProfile(supabase, user);
  if (
    !profile ||
    profile.id !== user.id ||
    !isCustomerRole(profile.role)
  ) {
    return {
      profile,
      capabilities: NO_CAPABILITIES,
      runnerCapabilityUnavailable: false,
    };
  }

  let runnerCapability = false;
  let runnerCapabilityUnavailable = false;
  try {
    const { data, error } = await supabase.rpc(
      "current_user_has_approved_runner_capability",
    );
    if (error || typeof data !== "boolean") {
      runnerCapabilityUnavailable = true;
    } else {
      runnerCapability = data;
    }
  } catch {
    runnerCapabilityUnavailable = true;
  }

  return {
    profile,
    capabilities: {
      customer: true,
      runner: runnerCapability,
    },
    runnerCapabilityUnavailable,
  };
}

export type SignedInAccountAccess = {
  user: User | null;
  profile: CustomerProfile | null;
  capabilities: AccountCapabilities;
  status: AccountAccessStatus;
  code: string | null;
};

export async function getSignedInAccountAccess(
  supabase: SupabaseClient,
): Promise<SignedInAccountAccess> {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    const invalid = isInvalidAuthenticationError(error);

    return {
      user: null,
      profile: null,
      capabilities: NO_CAPABILITIES,
      status: invalid ? "invalid_authentication" : "service_unavailable",
      code: invalid ? "INVALID_ACCESS_TOKEN" : "AUTHENTICATION_SERVICE_UNAVAILABLE",
    };
  }

  if (!data.user) {
    return {
      user: null,
      profile: null,
      capabilities: NO_CAPABILITIES,
      status: "invalid_authentication",
      code: "INVALID_ACCESS_TOKEN",
    };
  }

  if (!isEmailVerified(data.user)) {
    return {
      user: null,
      profile: null,
      capabilities: NO_CAPABILITIES,
      status: "email_not_verified",
      code: "EMAIL_NOT_VERIFIED",
    };
  }

  try {
    const {
      profile,
      capabilities,
      runnerCapabilityUnavailable,
    } = await getAccountAccess(supabase, data.user);
    if (!profile) {
      return {
        user: null,
        profile: null,
        capabilities: NO_CAPABILITIES,
        status: "profile_missing",
        code: "APPLICATION_PROFILE_MISSING",
      };
    }
    if (profile.id !== data.user.id || !isCustomerRole(profile.role)) {
      return {
        user: data.user,
        profile,
        capabilities: NO_CAPABILITIES,
        status: "access_denied",
        code: "WORKSPACE_ACCESS_DENIED",
      };
    }
    if (runnerCapabilityUnavailable) {
      return {
        user: data.user,
        profile,
        capabilities,
        status: "capability_unavailable",
        code: "CAPABILITY_SERVICE_UNAVAILABLE",
      };
    }
    return {
      user: data.user,
      profile,
      capabilities,
      status: "authenticated",
      code: null,
    };
  } catch {
    return {
      user: null,
      profile: null,
      capabilities: NO_CAPABILITIES,
      status: "service_unavailable",
      code: "AUTHENTICATION_SERVICE_UNAVAILABLE",
    };
  }
}

export async function requireWorkspaceUser(
  supabase: SupabaseClient,
  workspace: Workspace,
) {
  const access = await getSignedInAccountAccess(supabase);
  if (!access.user || !access.capabilities[workspace]) {
    return { ...access, user: null };
  }
  return access;
}

export async function updateCustomerProfileName(
  supabase: SupabaseClient,
  user: User,
  fullName: string,
) {
  return supabase
    .from("profiles")
    .update({ full_name: fullName })
    .eq("id", user.id)
    .select("id, email, full_name")
    .single();
}

export async function ensureCustomerProfile(
  supabase: SupabaseClient,
  user: User,
) {
  let profile = await getCustomerProfile(supabase, user);
  if (profile) return profile;

  const fullName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim().slice(0, 100)
      : null;

  const { error } = await supabase.from("profiles").insert({
    id: user.id,
    full_name: fullName || null,
    role: "client",
  });
  if (error && error.code !== "23505") {
    throw new Error("Unable to provision customer profile.");
  }

  profile = await getCustomerProfile(supabase, user);
  if (!profile) throw new Error("Customer profile is not available.");
  return profile;
}

export async function requireCustomerUser(supabase: SupabaseClient) {
  return requireWorkspaceUser(supabase, "customer");
}
