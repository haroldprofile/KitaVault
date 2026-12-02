export function SplashScreen({ visible }: { visible: boolean }) {
  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1F44] via-[#102957] to-[#0B1F44] px-6 text-white transition-opacity duration-300"
      aria-label="Loading KitaVault"
    >
      <div className="flex flex-col items-center">
        <div className="animate-splash-pulse flex h-24 w-24 items-center justify-center rounded-3xl bg-white/95 p-3 shadow-2xl ring-2 ring-brand-gold/60">
          <img
            src="/logo-mark.png"
            alt="KitaVault"
            className="h-full w-full object-contain"
          />
        </div>

        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-white">
          Kita<span className="text-brand-emerald">Vault</span>
        </h1>
        <p className="mt-1 text-xs font-medium tracking-widest text-brand-gold uppercase">
          Your Business · Under Control
        </p>

        {/* Emerald-Gold Shimmer Progress */}
        <div className="mt-6 h-1.5 w-44 overflow-hidden rounded-full bg-white/15">
          <div className="animate-shimmer h-full w-1/2 rounded-full bg-gradient-to-r from-brand-emerald via-brand-gold to-brand-emerald" />
        </div>
      </div>
    </div>
  );
}
