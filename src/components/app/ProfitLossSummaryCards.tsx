import type { LucideIcon } from "lucide-react";
import { BadgePercent, Coins, Percent, Receipt, TrendingDown, TrendingUp, WalletCards } from "lucide-react";
import { formatMoney, formatPercent, type ProfitLossSummary } from "@/lib/profit-loss";
import { cn } from "@/lib/utils";

interface SummaryCardDefinition {
  key: string;
  label: string;
  value: string;
  icon: LucideIcon;
  tone: string;
  negative?: boolean;
}

export function ProfitLossSummaryCards({
  summary,
  detailed = false,
}: {
  summary: ProfitLossSummary;
  detailed?: boolean;
}) {
  const cards: SummaryCardDefinition[] = [
    {
      key: "invoice",
      label: "Total Invoice Amount",
      value: formatMoney(summary.invoiceAmount),
      icon: Receipt,
      tone: "bg-accent text-primary",
    },
    ...(detailed
      ? [
          {
            key: "subtotal",
            label: "Total Subtotal / Cost Before VAT",
            value: formatMoney(summary.subtotal),
            icon: Coins,
            tone: "bg-secondary text-secondary-foreground",
          },
          {
            key: "vat",
            label: "Total VAT (5%)",
            value: formatMoney(summary.vat),
            icon: BadgePercent,
            tone: "bg-brand/25 text-brand-foreground",
          },
        ]
      : []),
    {
      key: "cost",
      label: "Total Cost Including VAT",
      value: formatMoney(summary.totalCost),
      icon: WalletCards,
      tone: "bg-brand/25 text-brand-foreground",
    },
    {
      key: "profit",
      label: "Total Profit / Loss",
      value: formatMoney(summary.profit),
      icon: summary.profit < 0 ? TrendingDown : TrendingUp,
      tone: summary.profit < 0 ? "bg-destructive/10 text-destructive" : "bg-success/15 text-success",
      negative: summary.profit < 0,
    },
    {
      key: "margin",
      label: "Overall Profit Margin",
      value: formatPercent(summary.margin),
      icon: Percent,
      tone: summary.margin < 0 ? "bg-destructive/10 text-destructive" : "bg-primary text-primary-foreground",
      negative: summary.margin < 0,
    },
  ];

  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", detailed ? "lg:grid-cols-3 xl:grid-cols-6" : "lg:grid-cols-4")}>
      {cards.map((card) => (
        <section key={card.key} className="rounded-xl border bg-card p-4 shadow-card">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-medium leading-5 text-muted-foreground">{card.label}</p>
            <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", card.tone)}>
              <card.icon className="h-4 w-4" />
            </span>
          </div>
          <p
            className={cn(
              "tabular mt-2 break-words text-xl font-semibold tracking-tight",
              card.negative ? "text-destructive" : "text-foreground",
            )}
          >
            {card.value}
          </p>
        </section>
      ))}
    </div>
  );
}
