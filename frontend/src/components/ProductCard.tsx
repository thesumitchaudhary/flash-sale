import type { Product } from "../types/product.types";
import { formatPrice } from "../utils/formatters";
import { StockCounter } from "./StockCounter";

type ProductCardProps = {
  product: Product;
};

export function ProductCard({ product }: ProductCardProps) {
  return (
    <section className="overflow-hidden rounded-[2rem] border border-white/10 bg-slate-900/70 shadow-2xl shadow-black/30">
      <div className="grid gap-0 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="relative min-h-72 bg-[radial-gradient(circle_at_top,_rgba(251,191,36,0.25),_transparent_55%),linear-gradient(160deg,#0f172a,#111827)] p-8">
          <div className="absolute left-6 top-6 rounded-full bg-amber-400 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-slate-950">
            Flash sale
          </div>
          <div className="flex h-full items-center justify-center">
            <svg
              viewBox="0 0 240 240"
              className="h-56 w-56 drop-shadow-2xl"
              aria-hidden="true"
            >
              <path
                d="M48 128c0-40 32-72 72-72s72 32 72 72"
                fill="none"
                stroke="#fbbf24"
                strokeWidth="14"
                strokeLinecap="round"
              />
              <rect
                x="36"
                y="118"
                width="40"
                height="70"
                rx="16"
                fill="#f8fafc"
              />
              <rect
                x="164"
                y="118"
                width="40"
                height="70"
                rx="16"
                fill="#f8fafc"
              />
              <rect
                x="46"
                y="130"
                width="20"
                height="46"
                rx="10"
                fill="#0f172a"
              />
              <rect
                x="174"
                y="130"
                width="20"
                height="46"
                rx="10"
                fill="#0f172a"
              />
            </svg>
          </div>
        </div>

        <div className="space-y-6 p-6 sm:p-8">
          <div>
            <p className="text-sm uppercase tracking-[0.25em] text-amber-300">
              Limited drop
            </p>
            <h1 className="mt-2 text-3xl font-semibold text-white sm:text-4xl">
              {product.name}
            </h1>
            <p className="mt-3 text-2xl font-medium text-amber-200">
              {formatPrice(product.price)}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <StockCounter
              label="Available"
              value={product.availableStock}
              tone="available"
            />
            <StockCounter
              label="Reserved"
              value={product.reservedStock}
              tone="reserved"
            />
            <StockCounter label="Sold" value={product.soldStock} tone="sold" />
          </div>
        </div>
      </div>
    </section>
  );
}
