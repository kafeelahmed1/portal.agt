import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, CircleDollarSign } from "lucide-react";
import { calculateRecord, formatMoney, formatPercent, type ProfitLossRecord, type ProfitLossSummary } from "@/lib/profit-loss";

const compactAmount = (value: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const tooltipStyle = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--popover-foreground)" };

export function ProfitLossChart({ summary, records = [], period = "all" }: { summary: ProfitLossSummary; records?: readonly ProfitLossRecord[]; period?: string }) {
  const isLoss = summary.profit < 0;
  const hasValues = summary.invoiceAmount > 0 || summary.totalCost > 0;
  const trend = useMemo(() => {
    const buckets = new Map<string, { key: string; invoice: number; cost: number; profit: number }>();
    for (const record of records) {
      const key = period === "all" ? record.invoice_date.slice(0, 7) : record.invoice_date;
      const point = buckets.get(key) ?? { key, invoice: 0, cost: 0, profit: 0 };
      const calculation = calculateRecord(record);
      point.invoice += record.invoice_amount;
      point.cost += calculation.totalCost;
      point.profit += calculation.profit;
      buckets.set(key, point);
    }
    return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key)).map((point) => ({
      ...point,
      label: new Intl.DateTimeFormat("en", period === "all" ? { month: "short", year: "2-digit", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${point.key.length === 7 ? `${point.key}-01` : point.key}T00:00:00Z`)),
    }));
  }, [records, period]);
  const distribution = !hasValues ? [{ name: "No data", value: 1, color: "var(--muted)" }] : isLoss
    ? [{ name: "Cost including VAT", value: summary.totalCost, color: "var(--destructive)" }]
    : [{ name: "Cost including VAT", value: summary.totalCost, color: "var(--chart-2)" }, { name: "Net profit", value: summary.profit, color: "var(--success)" }].filter((item) => item.value > 0);

  return (
    <div className="grid min-w-0 gap-8 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,1fr)]">
      <div className="min-w-0">
        <div className="mb-6 flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><BarChart3 className="h-4 w-4 text-primary" /> Financial performance</h3>
            <p className="mt-1 text-xs text-muted-foreground">{period === "all" ? "Monthly totals" : "Daily totals"} · AED</p>
          </div>
          <div className="text-right"><p className="text-xs text-muted-foreground">Net {isLoss ? "loss" : "profit"}</p><p className={`tabular mt-1 break-words text-base font-semibold ${isLoss ? "text-destructive" : "text-success"}`}>{formatMoney(summary.profit)}</p></div>
        </div>
        <div className="relative h-72 min-w-0" role="img" aria-label="Invoice amount, cost including VAT, and net profit or loss by reporting date">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} margin={{ top: 8, right: 4, bottom: 8, left: 0 }} barGap={3}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} minTickGap={24} dy={8} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={compactAmount} width={48} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--muted)", fillOpacity: 0.5 }} formatter={(value: number) => formatMoney(value)} />
              <ReferenceLine y={0} stroke="var(--border)" />
              <Bar dataKey="invoice" name="Invoice amount" fill="var(--chart-1)" radius={[3, 3, 0, 0]} maxBarSize={32} isAnimationActive={false} />
              <Bar dataKey="cost" name="Cost including VAT" fill="var(--chart-2)" radius={[3, 3, 0, 0]} maxBarSize={32} isAnimationActive={false} />
              <Bar dataKey="profit" name="Net profit / loss" radius={[3, 3, 0, 0]} maxBarSize={32} isAnimationActive={false}>
                {trend.map((point) => <Cell key={point.key} fill={point.profit < 0 ? "var(--destructive)" : "var(--success)"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          {!hasValues && <div className="absolute inset-0 flex items-center justify-center"><span className="bg-card px-4 py-2 text-sm text-muted-foreground">No financial data for this period</span></div>}
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-chart-1" />Invoice amount</span>
          <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-chart-2" />Cost + VAT</span>
          <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-success" />Profit</span>
          <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-destructive" />Loss</span>
        </div>
      </div>
      <div className="min-w-0 border-t pt-6 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><CircleDollarSign className="h-4 w-4 text-brand" /> Cost & profit balance</h3>
        <div className="relative mx-auto h-60 w-full max-w-80" role="img" aria-label={`Cost ${formatMoney(summary.totalCost)}; ${isLoss ? "loss" : "profit"} ${formatMoney(summary.profit)}; margin ${formatPercent(summary.margin)}`}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={distribution} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={80} outerRadius={102} paddingAngle={distribution.length > 1 ? 3 : 0} startAngle={90} endAngle={-270} isAnimationActive={false} stroke="var(--card)" strokeWidth={3} cornerRadius={4}>
                {distribution.map((item) => <Cell key={item.name} fill={item.color} />)}
              </Pie>
              {hasValues && <Tooltip contentStyle={tooltipStyle} formatter={(value: number) => formatMoney(value)} />}
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xs text-muted-foreground">Net margin</span>
            <span className={`tabular mt-1 text-2xl font-semibold ${isLoss ? "text-destructive" : "text-success"}`}>{formatPercent(summary.margin)}</span>
            <span className="mt-1 text-xs text-muted-foreground">{!hasValues ? "No records" : isLoss ? "Net loss" : "Net profit"}</span>
          </div>
        </div>
        <dl className="space-y-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2 border-b pb-3"><dt className="text-muted-foreground">Invoice amount</dt><dd className="tabular font-semibold">{formatMoney(summary.invoiceAmount)}</dd></div>
          <div className="flex flex-wrap justify-between gap-2"><dt className="flex items-center gap-2 text-muted-foreground"><span className={`h-2 w-2 rounded-full ${isLoss ? "bg-destructive" : "bg-chart-2"}`} />Cost including VAT</dt><dd className="tabular font-medium">{formatMoney(summary.totalCost)}</dd></div>
          <div className="flex flex-wrap justify-between gap-2"><dt className="flex items-center gap-2 text-muted-foreground"><span className={`h-2 w-2 rounded-full ${isLoss ? "bg-destructive" : "bg-success"}`} />Net {isLoss ? "loss" : "profit"}</dt><dd className={`tabular font-semibold ${isLoss ? "text-destructive" : "text-success"}`}>{formatMoney(summary.profit)}</dd></div>
        </dl>
        {isLoss && <p className="mt-4 text-xs text-destructive">Costs exceed invoice revenue by {formatMoney(Math.abs(summary.profit))}.</p>}
      </div>
    </div>
  );
}
