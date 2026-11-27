"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface VerifiedBadgeProps {
  className?: string;
  label?: string;
}

/**
 * Twitter/Instagram-style scalloped verified seal for recommended repositories.
 */
export function VerifiedBadge({
  className,
  label = "Repositório recomendado",
}: VerifiedBadgeProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={label}
            className={cn(
              "relative z-10 inline-flex shrink-0 items-center justify-center",
              className,
            )}
          />
        }
      >
        <svg
          viewBox="0 0 24 24"
          className="size-[17px]"
          aria-hidden="true"
        >
          <path
            fill="#1D9BF0"
            d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34z"
          />
          <path
            fill="#ffffff"
            d="M10.54 16.2a.996.996 0 0 1-.71-.29l-2.8-2.8a1 1 0 1 1 1.42-1.42l2.09 2.1 4.95-4.96a1 1 0 1 1 1.42 1.42l-5.66 5.66a.996.996 0 0 1-.71.29z"
          />
        </svg>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
