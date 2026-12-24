"use client";

import { useState } from "react";
import { RUNNER_PREFERENCES_FIXTURE } from "../../lib/runner-dashboard-data";

export default function RunnerProfileSettings({
  fullName,
  email,
}: {
  fullName: string;
  email: string | null;
}) {
  const [preferences, setPreferences] = useState(RUNNER_PREFERENCES_FIXTURE);
  const [changed, setChanged] = useState(false);

  const updatePreference = (
    preference: keyof typeof RUNNER_PREFERENCES_FIXTURE,
    checked: boolean,
  ) => {
    setPreferences((current) => ({ ...current, [preference]: checked }));
    setChanged(true);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
      <section
        aria-labelledby="runner-profile-heading"
        className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
      >
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
          Account information
        </p>
        <h2 id="runner-profile-heading" className="mt-2 text-xl font-bold">
          Runner profile
        </h2>
        <dl className="mt-5 space-y-4">
          <div>
            <dt className="text-xs text-white/45">Name</dt>
            <dd className="mt-1 text-sm text-white/85">{fullName || "Not set"}</dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Email</dt>
            <dd className="mt-1 break-all text-sm text-white/85">
              {email ?? "Not available"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Workspace access</dt>
            <dd className="mt-1 text-sm text-[#a5f2bd]">
              Runner capability active
            </dd>
          </div>
        </dl>
        <p className="mt-5 text-xs leading-5 text-white/40">
          Profile information is read from the signed-in ERS account. No
          additional profile changes are made here.
        </p>
      </section>

      <section
        aria-labelledby="runner-settings-heading"
        className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
      >
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
          Settings preview
        </p>
        <h2 id="runner-settings-heading" className="mt-2 text-xl font-bold">
          Runner preferences
        </h2>
        <p className="mt-2 text-sm leading-6 text-white/55">
          These sample controls are local to this page and are not saved.
        </p>
        <div className="mt-5 space-y-3">
          <PreferenceToggle
            label="Errand notifications"
            description="Preview alerts for new and active errands"
            checked={preferences.errandNotifications}
            onChange={(checked) =>
              updatePreference("errandNotifications", checked)
            }
          />
          <PreferenceToggle
            label="Email updates"
            description="Preview account and activity updates"
            checked={preferences.emailUpdates}
            onChange={(checked) => updatePreference("emailUpdates", checked)}
          />
        </div>
        {changed && (
          <p role="status" className="mt-4 text-xs text-white/45">
            Preview updated locally. No account setting was saved.
          </p>
        )}
      </section>
    </div>
  );
}

function PreferenceToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/10 px-4 py-3">
      <span>
        <span className="block text-sm font-semibold text-white">{label}</span>
        <span className="mt-1 block text-xs text-white/45">{description}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 accent-[#19c963] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#68e992]"
      />
    </label>
  );
}
