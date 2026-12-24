export default function AboutPage() {
  return (
    <main className="bg-[#0B0D12] text-white">
      <div className="max-w-5xl mx-auto px-6 py-24">

        {/* HERO */}
        <div className="mb-20">
          <h1 className="text-4xl md:text-6xl font-bold leading-tight mb-6">
            ERS is a connected marketplace for getting everyday errands done in Lagos.
          </h1>

          <p className="text-lg text-white/60 max-w-2xl leading-relaxed">
            ERS connects customers with runners through a structured errand experience, from
            making a request to tracking it through completion.
          </p>
        </div>

        {/* WHY NOW */}
        <div className="mb-20">
          <h2 className="text-sm tracking-widest text-[#1ED760] mb-4">
            WHY ERS
          </h2>

          <p className="text-white/70 leading-relaxed">
            Lagos is a busy, fast-moving city. Traffic, queues, and everyday logistics can take
            valuable time away from work, family, and other priorities.
          </p>

          <p className="text-white/70 mt-4 leading-relaxed">
            ERS gives customers a way to connect with runners for errands such as deliveries,
            pickups, shopping, and other everyday tasks.
          </p>
        </div>

        {/* WHAT WE DO */}
        <div className="mb-20">
          <h2 className="text-sm tracking-widest text-[#1ED760] mb-4">
            WHAT ERS DOES
          </h2>

          <p className="text-white/70 leading-relaxed">
            Customers describe an errand, a runner can take it on, and progress is visible through
            the marketplace experience.
          </p>

          <p className="text-white/70 mt-4 leading-relaxed">
            The marketplace brings everyday requests, runner coordination, and errand updates
            together in one connected service.
          </p>
        </div>

        {/* MISSION + VISION */}
        <div className="grid md:grid-cols-2 gap-12 mb-20">

          <div>
            <h2 className="text-sm tracking-widest text-[#1ED760] mb-4">
              MISSION
            </h2>
            <p className="text-white/70 leading-relaxed">
              Eliminate everyday friction by making real-world tasks instantly accessible.
            </p>
          </div>

          <div>
            <h2 className="text-sm tracking-widest text-[#1ED760] mb-4">
              VISION
            </h2>
            <p className="text-white/70 leading-relaxed">
              Make dependable on-demand services easier to access across Africa.
            </p>
          </div>

        </div>

        {/* EDGE */}
        <div className="mb-20">
          <h2 className="text-sm tracking-widest text-[#1ED760] mb-4">
            OUR EDGE
          </h2>

          <ul className="space-y-4 text-white/70">
            <li>• Built specifically for Lagos — not adapted from other markets</li>
            <li>• Real-time tracking and transparency at every step</li>
            <li>• Verified runners with accountability systems</li>
            <li>• Designed for speed, not bureaucracy</li>
          </ul>
        </div>

        {/* FUTURE */}
        <div className="mb-20">
          <h2 className="text-sm tracking-widest text-[#1ED760] mb-4">
            WHERE THIS GOES
          </h2>

          <p className="text-white/70 leading-relaxed">
            ERS connects customers and runners to get everyday tasks done.
          </p>

          <p className="text-white/70 mt-4 leading-relaxed">
            The marketplace is designed to make local services more visible, coordinated, and
            accessible.
          </p>
        </div>

        {/* CLOSING */}
        <div className="border-t border-white/10 pt-10">
          <p className="text-white/50 text-sm">
            ERS makes everyday errands easier to coordinate.
          </p>
        </div>

      </div>
    </main>
  );
}