import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "paper";
type Size = "sm" | "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium " +
  "transition-[transform,background-color,border-color,opacity] duration-150 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent " +
  "focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950 " +
  "disabled:cursor-not-allowed disabled:opacity-45 active:not-disabled:scale-[0.98]";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-on-accent hover:not-disabled:bg-accent-soft",
  secondary:
    "border border-ink-700 bg-ink-850 text-ink-200 hover:not-disabled:border-ink-600 hover:not-disabled:bg-ink-800",
  ghost: "text-ink-300 hover:not-disabled:bg-ink-850 hover:not-disabled:text-ink-200",
  paper:
    "border border-paper-edge bg-white/60 text-paper-muted hover:not-disabled:bg-white hover:not-disabled:text-paper-ink focus-visible:ring-offset-paper",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-[0.95rem]",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
}) {
  return (
    <button
      type={type}
      className={cn(BASE, VARIANTS[variant], SIZES[size], className)}
      {...props}
    />
  );
}
