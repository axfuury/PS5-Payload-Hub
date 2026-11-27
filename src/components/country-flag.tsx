"use client";

import { useId } from "react";
import type { DescriptionLanguage } from "@/lib/translation-cache";
import { cn } from "@/lib/utils";

interface CountryFlagProps {
  lang: DescriptionLanguage;
  className?: string;
}

/**
 * Renders crisp inline SVG country flags so PS5 WebKit and desktop/mobile
 * browsers never fall back to missing Unicode flag emoji glyphs.
 */
export function CountryFlag({ lang, className }: CountryFlagProps) {
  const clipId = useId();

  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className={cn("size-5 shrink-0 rounded-full ring-1 ring-white/20", className)}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="12" cy="12" r="12" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        {lang === "en" && (
          <>
            <rect width="24" height="24" fill="#F8FAFC" />
            <rect y="0" width="24" height="3.4" fill="#DC2626" />
            <rect y="6.8" width="24" height="3.4" fill="#DC2626" />
            <rect y="13.6" width="24" height="3.4" fill="#DC2626" />
            <rect y="20.4" width="24" height="3.6" fill="#DC2626" />
            <rect width="12.5" height="13.6" fill="#1E3A8A" />
            <circle cx="3.2" cy="3.5" r="0.85" fill="#F8FAFC" />
            <circle cx="6.3" cy="3.5" r="0.85" fill="#F8FAFC" />
            <circle cx="9.4" cy="3.5" r="0.85" fill="#F8FAFC" />
            <circle cx="4.7" cy="6.8" r="0.85" fill="#F8FAFC" />
            <circle cx="7.8" cy="6.8" r="0.85" fill="#F8FAFC" />
            <circle cx="3.2" cy="10.1" r="0.85" fill="#F8FAFC" />
            <circle cx="6.3" cy="10.1" r="0.85" fill="#F8FAFC" />
            <circle cx="9.4" cy="10.1" r="0.85" fill="#F8FAFC" />
          </>
        )}

        {lang === "pt" && (
          <>
            <rect width="24" height="24" fill="#009739" />
            <polygon points="12,3.2 21.2,12 12,20.8 2.8,12" fill="#FEDD00" />
            <circle cx="12" cy="12" r="4.5" fill="#012169" />
            <path
              d="M7.8 11.4c2.6-1 5.8-.7 8.4.8"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.15"
              strokeLinecap="round"
            />
          </>
        )}

        {lang === "es" && (
          <>
            <rect width="24" height="24" fill="#FFC400" />
            <rect y="0" width="24" height="6" fill="#AA151B" />
            <rect y="18" width="24" height="6" fill="#AA151B" />
            <rect x="6.5" y="9" width="3.5" height="6" rx="1" fill="#AD1519" />
          </>
        )}

        {lang === "fr" && (
          <>
            <rect x="0" width="8" height="24" fill="#002654" />
            <rect x="8" width="8" height="24" fill="#FFFFFF" />
            <rect x="16" width="8" height="24" fill="#CE1126" />
          </>
        )}
      </g>
    </svg>
  );
}
