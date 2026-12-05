import Link from "next/link";
import {
  getAvailableWorkspacePaths,
  type WorkspacePath,
} from "../../lib/customer-auth";
import type { AccountCapabilities } from "../../lib/customer-profile";

const WORKSPACE_LABELS: Record<WorkspacePath, string> = {
  "/customer": "Customer",
  "/runner": "Runner",
};

export default function WorkspaceSwitcher({
  active,
  capabilities,
}: {
  active: WorkspacePath;
  capabilities: AccountCapabilities;
}) {
  const workspaces = getAvailableWorkspacePaths(capabilities);
  if (workspaces.length < 2) return null;

  return (
    <div role="group" aria-label="Workspaces" className="flex items-center gap-2">
      {workspaces.map((workspace) => (
        <Link
          key={workspace}
          href={workspace}
          aria-current={workspace === active ? "page" : undefined}
          className={`rounded-full px-3 py-2 text-xs font-semibold transition ${
            workspace === active
              ? "bg-[#19c963]/15 text-[#68e992]"
              : "text-white/60 hover:text-white"
          }`}
        >
          {WORKSPACE_LABELS[workspace]}
        </Link>
      ))}
    </div>
  );
}
