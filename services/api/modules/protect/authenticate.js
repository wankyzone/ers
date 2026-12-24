import {
  AUTH_ERROR_CODES,
  verifyAccessToken,
  getApplicationUser,
} from "./authService.js";

const AUTH_FAILURE_RESPONSES = {
  [AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN]: {
    status: 401,
    message: "Invalid or expired access token.",
  },
  [AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED]: {
    status: 403,
    message: "Email verification is required.",
  },
  [AUTH_ERROR_CODES.APPLICATION_PROFILE_MISSING]: {
    status: 403,
    message: "Application user not found.",
  },
  [AUTH_ERROR_CODES.AUTHENTICATION_SERVICE_UNAVAILABLE]: {
    status: 503,
    message: "Authentication service unavailable.",
  },
};

function sendAuthFailure(res, code, messageOverride) {
  const failure =
    AUTH_FAILURE_RESPONSES[code] ??
    AUTH_FAILURE_RESPONSES[AUTH_ERROR_CODES.AUTHENTICATION_SERVICE_UNAVAILABLE];

  return res.status(failure.status).json({
    success: false,
    code: AUTH_FAILURE_RESPONSES[code]
      ? code
      : AUTH_ERROR_CODES.AUTHENTICATION_SERVICE_UNAVAILABLE,
    message: messageOverride ?? failure.message,
  });
}

/**
 * Wanky Protect authentication middleware.
 *
 * Responsibilities:
 * 1. Read the Bearer token.
 * 2. Verify the token with Supabase Auth.
 * 3. Resolve the corresponding ERS account.
 * 4. Attach trusted identity information to req.user.
 */
export async function authenticate(
  req,
  res,
  next,
  authService = { verifyAccessToken, getApplicationUser },
) {
  try {
    const authorization = req.headers.authorization;

    if (!authorization) {
      return sendAuthFailure(
        res,
        AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN,
        "Authorization header is required.",
      );
    }

    const [scheme, token] = authorization.split(" ");

    if (
      scheme?.toLowerCase() !== "bearer" ||
      !token
    ) {
      return sendAuthFailure(
        res,
        AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN,
        "Authorization header must use the Bearer scheme.",
      );
    }

    const authResult = await authService.verifyAccessToken(token);

    if (!authResult.success) {
      return sendAuthFailure(res, authResult.code);
    }

    const accountResult = await authService.getApplicationUser(
      authResult.user.id
    );

    if (!accountResult.success) {
      return sendAuthFailure(res, accountResult.code);
    }

    req.user = {
      id: authResult.user.id,
      email:
        accountResult.user.email ??
        authResult.user.email ??
        null,
      role: accountResult.user.role,
      fullName: accountResult.user.full_name,
      kycVerified: accountResult.user.kyc_verified,
      pinSet: accountResult.user.pin_set,
      riskScore: accountResult.user.risk_score,
      verified: accountResult.user.verified,
      capabilities: accountResult.user.capabilities,
      aal: authResult.aal ?? null,
    };

    return next();
  } catch (error) {
    console.error(
      "[Wanky Protect] Authentication failure:",
      error
    );

    return res.status(503).json({
      success: false,
      code: AUTH_ERROR_CODES.AUTHENTICATION_SERVICE_UNAVAILABLE,
      message: "Authentication service unavailable.",
    });
  }
}
