import { useEffect, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function Field({ label, htmlFor, children, className, hint }: { label: string; htmlFor?: string; children: ReactNode; className?: string | undefined; hint?: string | undefined }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Number input that lets people type freely ("1.", "") and reports a number. */
export function NumberInput({
  value,
  onChange,
  className,
  min,
  step = "any",
  ...rest
}: { value: number; onChange: (n: number) => void; className?: string; min?: number; step?: string } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "min" | "step"
>) {
  const [text, setText] = useState(String(value ?? 0));
  useEffect(() => {
    const parsed = parseFloat(text);
    if (!(Number.isFinite(parsed) && parsed === value) && !(text === "" && value === 0)) setText(String(value ?? 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Input
      {...rest}
      inputMode="decimal"
      className={cn("tabular", className)}
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/[^0-9.\-]/g, "");
        setText(t);
        const n = parseFloat(t);
        const v = Number.isFinite(n) ? n : 0;
        onChange(min !== undefined ? Math.max(min, v) : v);
      }}
      onBlur={() => setText(String(value ?? 0))}
    />
  );
}

export function Section({ title, children, action, className }: { title: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={cn("animate-fade-up overflow-hidden rounded-xl border bg-card shadow-card", className)}>
      <div className="flex items-center justify-between gap-2 border-b bg-surface/70 px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-primary">
          <span className="bg-brand-gradient h-4 w-1 rounded-full" aria-hidden />
          {title}
        </h2>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}
