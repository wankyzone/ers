import supabase from "../../supabase.js";
import { resolveAccountCapabilities } from "./accountCapabilities.js";

export const AUTH_ERROR_CODES = Object.freeze({
  INVALID_ACCESS_TOKEN: "INVALID_ACCESS_TOKEN",
  EMAIL_NOT_VERIFIED: "EMAIL_NOT_VERIFIED",
  APPLICATION_PROFILE_MISSING: "APPLICATION_PROFILE_MISSING",
  AUTHENTICATION_SERVICE_UNAVAILABLE: "AUTHENTICATION_SERVICE_UNAVAILABLE",
});

const INVALID_TOKEN_MESSAGE = "Invalid or expired access token.";
const EMAIL_NOT_VERIFIED_MESSAGE = "Email verification is required.";
const PROFILE_MISSING_MESSAGE = "Application user not found.";
const SERVICE_UNAVAILABLE_MESSAGE = "Authentication service unavailable.";
const INVALID_TOKEN_ERROR_CODES = new Set([
  "bad_jwt",
  "invalid_jwt",
  "session_expired",
  "session_not_found",
  "token_expired",
  "user_not_found",
]);
const INVALID_TOKEN_ERROR_NAMES = new Set([
  "AuthInvalidJwtError",
  "AuthSessionMissingError",
]);

function isInvalidTokenError(error) {
  return (
    INVALID_TOKEN_ERROR_CODES.has(error?.code) ||
    INVALID_TOKEN_ERROR_NAMES.has(error?.name)
  );
}

function logLookupFailure(context, userId, error) {
  console.error(`[Wanky Protect] ${context}:`, {
    userId,
    code: error?.code,
    message: error?.message,
    details: error?.details,
    hint: error?.hint,
  });
}

function serviceUnavailable() {
  return {
    success: false,
    code: AUTH_ERROR_CODES.AUTHENTICATION_SERVICE_UNAVAILABLE,
    message: SERVICE_UNAVAILABLE_MESSAGE,
  };
}

export async function verifyAccessToken(token, auth = supabase.auth) {
  if (!token) {
    return {
      success: false,
      code: AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: INVALID_TOKEN_MESSAGE,
    };
  }

  let claimsResult;
  let userResult;

  try {
    if (typeof auth.getClaims !== "function") {
      return serviceUnavailable();
    }

    claimsResult = await auth.getClaims(token);
  } catch {
    return serviceUnavailable();
  }

  if (claimsResult?.error) {
    if (!isInvalidTokenError(claimsResult.error)) {
      return serviceUnavailable();
    }

    return {
      success: false,
      code: AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: INVALID_TOKEN_MESSAGE,
    };
  }

  const claims = claimsResult?.data?.claims;
  if (!claims?.sub) {
    return {
      success: false,
      code: AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: INVALID_TOKEN_MESSAGE,
    };
  }

  try {
    userResult = await auth.getUser(token);
  } catch {
    return serviceUnavailable();
  }

  if (userResult?.error) {
    if (!isInvalidTokenError(userResult.error)) {
      return serviceUnavailable();
    }

    return {
      success: false,
      code: AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: INVALID_TOKEN_MESSAGE,
    };
  }

  const user = userResult?.data?.user;

  if (!user) {
    return {
      success: false,
      code: AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: INVALID_TOKEN_MESSAGE,
    };
  }

  if (claims.sub !== user.id) {
    return {
      success: false,
      code: AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: INVALID_TOKEN_MESSAGE,
    };
  }

  if (!user.email_confirmed_at) {
    return {
      success: false,
      code: AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED,
      message: EMAIL_NOT_VERIFIED_MESSAGE,
    };
  }

  return {
    success: true,
    user,
    aal: claims.aal === "aal1" || claims.aal === "aal2"
      ? claims.aal
      : null,
  };
}

export async function getApplicationUser(userId, db = supabase) {
  const { data, error } = await db
    .from("profiles")
    .select(`
      id,
      email,
      role,
      date_of_birth,
      verified,
      created_at
    `)
    .eq("id", userId)
    .single();

  if (error) {
    if (error.code === "PGRST116") {
      return {
        success: false,
        code: AUTH_ERROR_CODES.APPLICATION_PROFILE_MISSING,
        message: PROFILE_MISSING_MESSAGE,
      };
    }

    logLookupFailure("Failed to resolve application user", userId, error);
    return serviceUnavailable();
  }

  if (!data) {
    console.error(
      "[Wanky Protect] Application profile missing:",
      userId
    );

    return {
      success: false,
      code: AUTH_ERROR_CODES.APPLICATION_PROFILE_MISSING,
      message: PROFILE_MISSING_MESSAGE,
    };
  }

  let runnerRecord = null;
  let kycRecord = null;
  if (
    data.verified === true &&
    (data.role === "client" || data.role === "runner")
  ) {
    const { data: runner, error: runnerError } = await db
      .from("runners")
      .select("id")
      .eq("id", userId)
      .maybeSingle();

    if (runnerError) {
      logLookupFailure(
        "Failed to resolve runner capability",
        userId,
        runnerError,
      );
      return serviceUnavailable();
    }

    runnerRecord = runner;

    if (runnerRecord) {
      const { data: application, error: applicationError } = await db
        .from("kyc_profiles")
        .select("status")
        .eq("user_id", userId)
        .eq("status", "approved")
        .limit(1)
        .maybeSingle();

      if (applicationError) {
        logLookupFailure(
          "Failed to resolve runner approval",
          userId,
          applicationError,
        );
        return serviceUnavailable();
      }

      kycRecord = application;
    }
  }

  return {
    success: true,
    user: {
      ...data,
      capabilities: resolveAccountCapabilities(data, runnerRecord, kycRecord),
    },
  };
}
