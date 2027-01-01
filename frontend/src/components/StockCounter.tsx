type StockCounterProps = {
  label: string;
  value: number;
  tone: "available" | "reserved" | "sold";
};

const toneClasses: Record<StockCounterProps["tone"], string> = {
  available: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  reserved: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  sold: "border-sky-400/30 bg-sky-400/10 text-sky-200",
};

export function StockCounter({ label, value, tone }: StockCounterProps) {
  return (
    <div className={`rounded-2xl border px-4 py-3 ${toneClasses[tone]}`}>
      <p className="text-xs uppercase tracking-[0.2em] opacity-80">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}
