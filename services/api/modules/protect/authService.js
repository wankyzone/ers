import supabase from "../../supabase.js";
import { resolveAccountCapabilities } from "./accountCapabilities.js";

export async function verifyAccessToken(token) {
  if (!token) {
    return {
      success: false,
      message: "Access token is required.",
    };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(token);

  if (error || !user) {
    return {
      success: false,
      message: "Invalid or expired access token.",
    };
  }

  return {
    success: true,
    user,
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
    console.error(
      "[Wanky Protect] Failed to resolve application user:",
      {
        userId,
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      }
    );

    return {
      success: false,
      message: "Application user not found.",
    };
  }

  if (!data) {
    console.error(
      "[Wanky Protect] Application profile missing:",
      userId
    );

    return {
      success: false,
      message: "Application user not found.",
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
      console.error(
        "[Wanky Protect] Failed to resolve runner capability:",
        {
          userId,
          code: runnerError.code,
          message: runnerError.message,
        }
      );

      return {
        success: false,
        message: "Application user capabilities are unavailable.",
      };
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
        console.error(
          "[Wanky Protect] Failed to resolve runner approval:",
          {
            userId,
            code: applicationError.code,
            message: applicationError.message,
          }
        );

        return {
          success: false,
          message: "Application user capabilities are unavailable.",
        };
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