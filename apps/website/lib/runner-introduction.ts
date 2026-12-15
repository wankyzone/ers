import type { SignedInAccountAccess } from "./customer-profile";

export const RUNNER_APPLICATION_PATH = "/runner/apply";
export const RUNNER_APPLICATION_LOGIN_PATH =
  "/login?next=/runner/apply";

export function getRunnerIntroductionApplicationHref(
  access: SignedInAccountAccess,
) {
  if (access.user && access.capabilities.runner) return "/runner";
  if (access.user && access.capabilities.customer) {
    return RUNNER_APPLICATION_PATH;
  }
  return RUNNER_APPLICATION_LOGIN_PATH;
}
