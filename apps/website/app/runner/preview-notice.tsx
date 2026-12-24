export default function RunnerPreviewNotice({
  children = "Sample data only. This preview is not connected to your runner account.",
}: {
  children?: string;
}) {
  return (
    <p
      role="note"
      className="mb-6 rounded-2xl border border-[#68e992]/15 bg-[#19c963]/[0.05] px-4 py-3 text-sm leading-6 text-white/65"
    >
      <span className="mr-2 font-bold uppercase tracking-[0.12em] text-[#a5f2bd]">
        Preview
      </span>
      {children}
    </p>
  );
}
