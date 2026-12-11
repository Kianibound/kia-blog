// Official VibeFarsi button registry: https://vibefarsi.ir/r/components/button.json
import * as React from "react";
import { cn } from "@/lib/utils";

type Variant = "default" | "secondary" | "outline" | "ghost" | "brand" | "destructive" | "destructive-outline" | "warning" | "warning-outline";
type Size = "sm" | "md" | "lg" | "icon" | "tool";

const variants: Record<Variant, string> = {
  default: "bg-primary text-primary-foreground hover:bg-primary/90 shadow-control active:shadow-press",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80 border-line border-border shadow-control active:shadow-press",
  outline: "border-line border-input bg-transparent hover:bg-accent hover:text-accent-foreground shadow-control active:shadow-press",
  ghost: "hover:bg-accent hover:text-accent-foreground",
  brand: "bg-brand text-brand-foreground hover:bg-brand/90 shadow-control active:shadow-press",
  destructive: "bg-destructive text-white hover:bg-destructive/90 shadow-control active:shadow-press",
  "destructive-outline": "border-line border-destructive bg-card text-destructive hover:bg-destructive/10 shadow-control active:shadow-press",
  warning: "bg-warning text-warning-foreground hover:bg-warning/90 shadow-control active:shadow-press",
  "warning-outline": "border-line border-warning-foreground bg-card text-warning-foreground hover:bg-warning shadow-control active:shadow-press",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-3.5 text-sm gap-1.5",
  md: "h-11 px-4.5 text-sm gap-2",
  lg: "h-12 px-6 text-base gap-2.5",
  icon: "size-11",
  tool: "h-9.5 min-w-10 px-2.5 text-sm gap-1.5",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  asChild?: boolean;
}

export function Button({ className, variant = "default", size = "md", type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap rounded-[12px] font-bold transition-[background-color,color,border-color,transform,box-shadow] duration-200 ease-out active:duration-75 motion-reduce:transition-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:pointer-events-none disabled:opacity-50 active:[transform:var(--press)]",
        "[&_svg]:pointer-events-none [&_svg]:size-[18px] [&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
