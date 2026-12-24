const scopes = new Map();

export function acquireMfaFlowScope(sessionKey) {
  let entry = scopes.get(sessionKey);
  if (!entry) {
    entry = {
      references: 0,
      enrollment: null,
      challenges: new Map(),
    };
    scopes.set(sessionKey, entry);
  }
  entry.references += 1;

  let released = false;
  return {
    async enrollOnce(operation) {
      if (!entry.enrollment) {
        const enrollment = Promise.resolve().then(operation);
        entry.enrollment = enrollment;
        enrollment.catch(() => {
          if (entry.enrollment === enrollment) entry.enrollment = null;
        });
      }
      return entry.enrollment;
    },

    async challengeOnce(factorId, operation) {
      if (!entry.challenges.has(factorId)) {
        const challenge = Promise.resolve().then(operation);
        entry.challenges.set(factorId, challenge);
        challenge.catch(() => {
          if (entry.challenges.get(factorId) === challenge) {
            entry.challenges.delete(factorId);
          }
        });
      }
      return entry.challenges.get(factorId);
    },

    invalidateChallenge(factorId) {
      entry.challenges.delete(factorId);
    },

    clearChallenges() {
      entry.challenges.clear();
    },

    clearEnrollment() {
      entry.enrollment = null;
    },

    release() {
      if (released) return;
      released = true;
      entry.references -= 1;
      queueMicrotask(() => {
        if (entry.references === 0 && scopes.get(sessionKey) === entry) {
          scopes.delete(sessionKey);
        }
      });
    },
  };
}

export function createEffectInstanceGuard(generationRef) {
  const generation = generationRef.current + 1;
  generationRef.current = generation;
  let cancelled = false;

  return {
    isCurrent: () =>
      !cancelled && generationRef.current === generation,
    cancel() {
      cancelled = true;
      if (generationRef.current === generation) {
        generationRef.current += 1;
      }
    },
  };
}
