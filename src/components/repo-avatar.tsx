"use client";

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

interface RepoAvatarProps {
  avatarUrl?: string;
  displayName: string;
  size?: "md" | "lg";
  className?: string;
}

function getRepoMonogram(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9]/g, "");
  if (!clean) return "P5";
  return clean.slice(0, 2).toUpperCase();
}

export function RepoAvatar({
  avatarUrl,
  displayName,
  size = "md",
  className,
}: RepoAvatarProps) {
  const [failed, setFailed] = useState(false);
  const px = size === "lg" ? 48 : 42;
  const isProjectIcon = Boolean(avatarUrl && !avatarUrl.includes("avatars.githubusercontent.com"));

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-sm border border-white/10 bg-[#080f1d] font-mono text-xs font-semibold text-sky-200 shadow-inner",
        size === "lg" ? "size-12" : "size-[42px]",
        isProjectIcon && "p-0.5",
        className,
      )}
    >
      {avatarUrl && !failed ? (
        <Image
          src={avatarUrl}
          alt={displayName}
          width={px}
          height={px}
          className={cn("size-full", isProjectIcon ? "object-contain" : "object-cover")}
          onError={() => setFailed(true)}
        />
      ) : (
        <span>{getRepoMonogram(displayName)}</span>
      )}
    </div>
  );
}
