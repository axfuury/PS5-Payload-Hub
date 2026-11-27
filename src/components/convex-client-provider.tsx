"use client";

import { useMemo, type ReactNode } from "react";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

interface ConvexClientProviderProps {
  children: ReactNode;
}

export function ConvexClientProvider({ children }: ConvexClientProviderProps) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

  const client = useMemo(() => {
    if (!convexUrl || !convexUrl.trim()) {
      return null;
    }
    return new ConvexReactClient(convexUrl.trim());
  }, [convexUrl]);

  if (!client) {
    return (
      <TooltipProvider>
        <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 text-center text-zinc-100">
          <div className="max-w-sm rounded-xl border border-zinc-800 bg-zinc-900/60 p-6">
            <h1 className="text-base font-semibold tracking-tight text-zinc-100">
              Catálogo indisponível
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              O endpoint de catálogo não está configurado neste ambiente.
            </p>
          </div>
        </div>
        <Toaster theme="dark" position="bottom-right" />
      </TooltipProvider>
    );
  }

  return (
    <ConvexProvider client={client}>
      <TooltipProvider>
        {children}
        <Toaster theme="dark" position="bottom-right" />
      </TooltipProvider>
    </ConvexProvider>
  );
}
