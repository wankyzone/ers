/**
 * Wanky Protect authorization middleware.
 *
 * Authentication answers:
 *   "Who is this user?"
 *
 * Authorization answers:
 *   "Is this user allowed to perform this action?"
 *
 * Usage:
 *   authorize("runner")
 *   authorize("admin")
 *   authorize("client", "runner")
 */
const ROLE_HIERARCHY = {
  admin: ["super_admin"],
};

function getAllowedRoles(allowedRoles) {
  const resolvedRoles = new Set(allowedRoles);

  for (const role of allowedRoles) {
    const inheritedRoles = ROLE_HIERARCHY[role] || [];
    inheritedRoles.forEach((inheritedRole) => resolvedRoles.add(inheritedRole));
  }

  return resolvedRoles;
}

export function authorize(...allowedRoles) {
  const resolvedAllowedRoles = getAllowedRoles(allowedRoles);

  return function authorizeRole(req, res, next) {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
    }

    const isAllowed = [...resolvedAllowedRoles].some((role) => {
      if (role === "admin" || role === "super_admin") {
        return req.user.role === role;
      }

      if (role === "client") {
        return req.user.capabilities?.customer === true;
      }

      if (role === "runner") {
        return req.user.capabilities?.runner === true;
      }

      return req.user.role === role;
    });

    if (!isAllowed) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to perform this action.",
      });
    }

    return next();
  };
}

export function authorizeAdmin() {
  return authorize("admin");
}