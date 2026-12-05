export default function CustomerPageHeader({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <header className="mb-7">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
        Customer workspace
      </p>
      <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
        {title}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60 sm:text-base">
        {description}
      </p>
    </header>
  );
}
