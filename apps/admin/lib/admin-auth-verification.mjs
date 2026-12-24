export function createAdminVerificationGate() {
  const inFlightTokens = new Map();
  let lastVerifiedToken = null;
  let generation = 0;

  return {
    async run(token, verify) {
      if (!token || token === lastVerifiedToken || inFlightTokens.has(token)) {
        return false;
      }

      const runGeneration = generation;
      const operation = {};
      inFlightTokens.set(token, operation);
      try {
        const verified = await verify();
        if (generation !== runGeneration) return false;
        if (verified) {
          lastVerifiedToken = token;
        }
        return true;
      } finally {
        if (inFlightTokens.get(token) === operation) {
          inFlightTokens.delete(token);
        }
      }
    },
    reset() {
      generation += 1;
      lastVerifiedToken = null;
      inFlightTokens.clear();
    },
  };
}

export function commitAdminAuthRoute({
  route,
  isCurrent,
  setIsLoading,
  navigate,
}) {
  if (!isCurrent()) return false;

  setIsLoading(false);
  if (!isCurrent()) return false;

  if (route !== "/dashboard") {
    navigate(route);
  }
  return true;
}
