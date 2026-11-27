"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SUGGEST_CATEGORY_OPTIONS, type RepoCategory } from "@/lib/format";

interface SuggestRepoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRepoSuggested?: (canonicalSlug: string) => void;
}

const SLUG_HINT_RE = /^(?:https?:\/\/github\.com\/|github\.com\/)?[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+/i;

function mapSuggestError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  if (/invalid github/i.test(raw)) {
    return "Informe uma URL do GitHub ou slug owner/repo válido.";
  }
  if (/rate limit/i.test(raw)) {
    return "Limite temporário de envios atingido. Tente novamente em instantes.";
  }
  return "Não foi possível enviar o repositório agora. Tente novamente.";
}

export function SuggestRepoDialog({
  open,
  onOpenChange,
  onRepoSuggested,
}: SuggestRepoDialogProps) {
  const suggestMutation = useMutation(api.repositories.suggestRepository);

  const [repoInput, setRepoInput] = useState("");
  const [category, setCategory] = useState<RepoCategory>("tools");
  const [firmwareHint, setFirmwareHint] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const categoryLabel =
    SUGGEST_CATEGORY_OPTIONS.find((item) => item.value === category)?.label ?? "Ferramentas";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = repoInput.trim();
    if (!trimmed || !SLUG_HINT_RE.test(trimmed)) {
      setErrorMessage("Informe uma URL do GitHub ou slug no formato owner/repo.");
      return;
    }

    const firmwares = firmwareHint
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await suggestMutation({
        repoInput: trimmed,
        category,
        firmwares: firmwares.length > 0 ? firmwares : undefined,
      });

      if (result.status === "existing") {
        toast.info(`Repositório ${result.canonicalSlug} já existe no catálogo.`);
      } else {
        toast.success(`Repositório ${result.canonicalSlug} adicionado e enfileirado.`);
      }

      setRepoInput("");
      setFirmwareHint("");
      setCategory("tools");
      onOpenChange(false);
      onRepoSuggested?.(result.canonicalSlug);
    } catch (err) {
      const message = mapSuggestError(err);
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-zinc-800 bg-zinc-950 text-zinc-100 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold tracking-tight text-zinc-100">
            Sugerir Repositório
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-400">
            Envie um repositório público do GitHub com releases de payload PS5.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="suggest-repo-input" className="text-xs font-medium text-zinc-300">
              URL ou Slug
            </label>
            <Input
              id="suggest-repo-input"
              type="text"
              placeholder="owner/repo ou https://github.com/owner/repo"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              className="h-9 border-zinc-800 bg-zinc-900/70 font-mono text-base text-zinc-100 placeholder:text-zinc-600 md:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Categoria</label>
              <Select
                value={category}
                onValueChange={(value) => {
                  if (
                    value === "tools" ||
                    value === "game_patches" ||
                    value === "loaders" ||
                    value === "servers" ||
                    value === "homebrew" ||
                    value === "other"
                  ) {
                    setCategory(value);
                  }
                }}
              >
                <SelectTrigger className="h-9 data-[size=default]:h-9 w-full border-zinc-800 bg-zinc-900/70 text-xs text-zinc-100">
                  <SelectValue>{categoryLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent className="border-zinc-800 bg-zinc-900 text-zinc-100">
                  {SUGGEST_CATEGORY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value} className="text-xs">
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="suggest-fw-input" className="text-xs font-medium text-zinc-300">
                Firmware
              </label>
              <Input
                id="suggest-fw-input"
                type="text"
                placeholder="4.03, 4.50, 4.51"
                value={firmwareHint}
                onChange={(e) => setFirmwareHint(e.target.value)}
                className="h-9 border-zinc-800 bg-zinc-900/70 font-mono text-base text-zinc-100 placeholder:text-zinc-600 md:text-sm"
              />
            </div>
          </div>

          {errorMessage ? (
            <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {errorMessage}
            </p>
          ) : null}

          <DialogFooter className="border-zinc-800 bg-zinc-900/50">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-sky-500 font-medium text-zinc-950 hover:bg-sky-400"
            >
              {submitting ? <Loader2 className="size-3.5 animate-spin" /> : null}
              <span>Sugerir Repositório</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
