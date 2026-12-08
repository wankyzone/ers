"use client";

import { useState } from "react";
import { CUSTOMER_PREFERENCES_FIXTURE } from "../../lib/customer-dashboard-data";

export default function ProfileSettings() {
  const [preferences, setPreferences] = useState(
    CUSTOMER_PREFERENCES_FIXTURE,
  );
  const [changed, setChanged] = useState(false);

  const updatePreference = (
    preference: keyof typeof CUSTOMER_PREFERENCES_FIXTURE,
    checked: boolean,
  ) => {
    setPreferences((current) => ({ ...current, [preference]: checked }));
    setChanged(true);
  };

  return (
    <section
      aria-labelledby="customer-preferences-heading"
      className="mt-6 max-w-3xl rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
    >
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
        Preferences preview
      </p>
      <h2 id="customer-preferences-heading" className="mt-2 text-xl font-bold">
        Account preferences
      </h2>
      <p className="mt-2 text-sm leading-6 text-white/55">
        Adjust these sample settings to preview the controls. Preferences are
        not saved to your account.
      </p>
      <div className="mt-5 space-y-4">
        <label className="flex min-h-12 items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/10 px-4 py-3">
          <span>
            <span className="block text-sm font-semibold text-white">
              Errand updates
            </span>
            <span className="mt-1 block text-xs text-white/45">
              Updates about requests and delivery progress
            </span>
          </span>
          <input
            type="checkbox"
            checked={preferences.errandUpdates}
            onChange={(event) =>
              updatePreference("errandUpdates", event.target.checked)
            }
            className="h-5 w-5 accent-[#19c963] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#68e992]"
          />
        </label>
        <label className="flex min-h-12 items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/10 px-4 py-3">
          <span>
            <span className="block text-sm font-semibold text-white">
              Product news
            </span>
            <span className="mt-1 block text-xs text-white/45">
              Occasional ERS product announcements
            </span>
          </span>
          <input
            type="checkbox"
            checked={preferences.productNews}
            onChange={(event) =>
              updatePreference("productNews", event.target.checked)
            }
            className="h-5 w-5 accent-[#19c963] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#68e992]"
          />
        </label>
      </div>
      {changed && (
        <p role="status" className="mt-4 text-xs text-white/45">
          Preview updated locally. No account preference was saved.
        </p>
      )}
    </section>
  );
}
