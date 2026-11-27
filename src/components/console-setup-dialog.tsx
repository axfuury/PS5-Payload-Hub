"use client";

import { useState } from "react";
import { Check, Copy, Loader2, RefreshCw, Terminal, Wifi, WifiOff } from "lucide-react";
import { toast } from "sonner";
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
  checkBridgeHealth,
  DEFAULT_BRIDGE_PORT,
  DEFAULT_PS5_PORT,
  isValidLanHost,
  saveBridgeConfig,
  testPs5Reachability,
  type BridgeConfig,
} from "@/lib/bridge-client";
import { cn } from "@/lib/utils";

const BRIDGE_START_COMMAND = "cd packages/bridge && npm run build && node dist/cli.js";

interface ConsoleSetupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: BridgeConfig;
  bridgeOnline: boolean;
  bridgeVersion?: string;
  onConfigSaved: (config: BridgeConfig) => void;
  onBridgeStatusChange: (online: boolean, version?: string) => void;
  onReachabilityTested: (reachable: boolean) => void;
}

export function ConsoleSetupDialog({
  open,
  onOpenChange,
  config,
  bridgeOnline,
  bridgeVersion,
  onConfigSaved,
  onBridgeStatusChange,
  onReachabilityTested,
}: ConsoleSetupDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-zinc-800 bg-zinc-950 text-zinc-100 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold tracking-tight text-zinc-100">
            Configurar PS5
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-400">
            Defina o IP local do console e mantenha a ponte ativa neste computador.
          </DialogDescription>
        </DialogHeader>

        {open ? (
          <ConsoleSetupForm
            key={`${config.ps5Host}:${config.ps5Port}:${config.bridgePort}`}
            onOpenChange={onOpenChange}
            config={config}
            bridgeOnline={bridgeOnline}
            bridgeVersion={bridgeVersion}
            onConfigSaved={onConfigSaved}
            onBridgeStatusChange={onBridgeStatusChange}
            onReachabilityTested={onReachabilityTested}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ConsoleSetupForm({
  onOpenChange,
  config,
  bridgeOnline,
  bridgeVersion,
  onConfigSaved,
  onBridgeStatusChange,
  onReachabilityTested,
}: Omit<ConsoleSetupDialogProps, "open">) {
  const [ps5Host, setPs5Host] = useState(config.ps5Host);
  const [ps5Port, setPs5Port] = useState(String(config.ps5Port));
  const [bridgePort, setBridgePort] = useState(String(config.bridgePort));
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    reachable: boolean;
    message: string;
  } | null>(null);

  const parseAndValidate = (): BridgeConfig | null => {
    const trimmedHost = ps5Host.trim();
    if (!trimmedHost) {
      setFormError("Informe o IP local do PS5 (ex: 192.168.1.50).");
      return null;
    }
    if (!isValidLanHost(trimmedHost)) {
      setFormError("Use um IP privado de rede local (192.168.x.x, 10.x.x.x) ou host .local.");
      return null;
    }

    const parsedPs5Port = Number(ps5Port.trim() || DEFAULT_PS5_PORT);
    if (!Number.isInteger(parsedPs5Port) || parsedPs5Port < 1 || parsedPs5Port > 65535) {
      setFormError("A porta do loader deve estar entre 1 e 65535.");
      return null;
    }

    const parsedBridgePort = Number(bridgePort.trim() || DEFAULT_BRIDGE_PORT);
    if (!Number.isInteger(parsedBridgePort) || parsedBridgePort < 1 || parsedBridgePort > 65535) {
      setFormError("A porta da ponte local deve estar entre 1 e 65535.");
      return null;
    }

    setFormError(null);
    return {
      ps5Host: trimmedHost,
      ps5Port: parsedPs5Port,
      bridgePort: parsedBridgePort,
    };
  };

  const handleCheckBridge = async () => {
    const parsedBridgePort = Number(bridgePort.trim() || DEFAULT_BRIDGE_PORT);
    const validPort =
      Number.isInteger(parsedBridgePort) && parsedBridgePort >= 1 && parsedBridgePort <= 65535
        ? parsedBridgePort
        : DEFAULT_BRIDGE_PORT;

    setCheckingBridge(true);
    try {
      const health = await checkBridgeHealth(validPort);
      onBridgeStatusChange(health.online, health.version);
      if (health.online) {
        toast.success("Ponte local detectada.");
      } else {
        toast.error("Ponte local offline neste computador.");
      }
    } finally {
      setCheckingBridge(false);
    }
  };

  const handleTestConnection = async () => {
    const valid = parseAndValidate();
    if (!valid) return;

    const saved = saveBridgeConfig(valid);
    onConfigSaved(saved);

    setTestingConnection(true);
    setTestResult(null);
    try {
      const health = await checkBridgeHealth(saved.bridgePort);
      onBridgeStatusChange(health.online, health.version);
      if (!health.online) {
        onReachabilityTested(false);
        setTestResult({
          reachable: false,
          message: "Ponte local offline. Execute o comando abaixo no computador antes de testar.",
        });
        return;
      }

      const reach = await testPs5Reachability(saved.ps5Host, saved.ps5Port, saved.bridgePort);
      if (!reach.ok) {
        onReachabilityTested(false);
        setTestResult({
          reachable: false,
          message: reach.error ?? "Não foi possível alcançar o console.",
        });
        return;
      }

      if (reach.reachable) {
        onReachabilityTested(true);
        const latencyLabel =
          typeof reach.latencyMs === "number" ? ` (${reach.latencyMs} ms)` : "";
        setTestResult({
          reachable: true,
          message: `Console pronto em ${saved.ps5Host}:${saved.ps5Port}${latencyLabel}.`,
        });
        toast.success("Conexão com o PS5 confirmada.");
      } else {
        onReachabilityTested(false);
        setTestResult({
          reachable: false,
          message: `Sem resposta na porta ${saved.ps5Port}. Confirme se o loader está ativo no PS5.`,
        });
      }
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = parseAndValidate();
    if (!valid) return;

    const saved = saveBridgeConfig(valid);
    onConfigSaved(saved);
    toast.success("Configuração do console salva.");
    onOpenChange(false);
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(BRIDGE_START_COMMAND);
      setCopiedCommand(true);
      toast.success("Comando copiado.");
      setTimeout(() => setCopiedCommand(false), 1800);
    } catch {
      toast.error("Não foi possível copiar o comando.");
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
          <div className="rounded-lg border border-zinc-800/90 bg-zinc-900/60 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {bridgeOnline ? (
                  <Wifi className="size-4 text-emerald-400" />
                ) : (
                  <WifiOff className="size-4 text-zinc-400" />
                )}
                <span className="text-xs font-medium text-zinc-200">
                  Ponte Local
                </span>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums",
                    bridgeOnline
                      ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                      : "border-zinc-700 bg-zinc-800/80 text-zinc-400",
                  )}
                >
                  {bridgeOnline ? `Online${bridgeVersion ? ` v${bridgeVersion}` : ""}` : "Offline"}
                </span>
              </div>

              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleCheckBridge}
                disabled={checkingBridge}
                className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
              >
                <RefreshCw className={cn("size-3", checkingBridge && "animate-spin")} />
                <span>Verificar</span>
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <Terminal className="size-3.5 shrink-0 text-zinc-500" />
                <code className="truncate font-mono text-[11px] text-zinc-300">
                  {BRIDGE_START_COMMAND}
                </code>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={handleCopyCommand}
                aria-label="Copiar comando da ponte"
                className="shrink-0 text-zinc-400 hover:text-zinc-100"
              >
                {copiedCommand ? (
                  <Check className="size-3 text-emerald-400" />
                ) : (
                  <Copy className="size-3" />
                )}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="ps5-host-input" className="text-xs font-medium text-zinc-300">
                IP do PS5
              </label>
              <Input
                id="ps5-host-input"
                type="text"
                inputMode="decimal"
                placeholder="192.168.1.50"
                value={ps5Host}
                onChange={(e) => setPs5Host(e.target.value)}
                className="h-9 border-zinc-800 bg-zinc-900/70 font-mono text-base text-zinc-100 placeholder:text-zinc-600 md:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ps5-port-input" className="text-xs font-medium text-zinc-300">
                Porta Loader
              </label>
              <Input
                id="ps5-port-input"
                type="number"
                min={1}
                max={65535}
                value={ps5Port}
                onChange={(e) => setPs5Port(e.target.value)}
                className="h-9 border-zinc-800 bg-zinc-900/70 font-mono text-base tabular-nums text-zinc-100 md:text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="bridge-port-input" className="text-xs font-medium text-zinc-300">
              Porta Local
            </label>
            <Input
              id="bridge-port-input"
              type="number"
              min={1}
              max={65535}
              value={bridgePort}
              onChange={(e) => setBridgePort(e.target.value)}
              className="h-9 border-zinc-800 bg-zinc-900/70 font-mono text-base tabular-nums text-zinc-100 md:text-sm"
            />
          </div>

          {formError ? (
            <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {formError}
            </p>
          ) : null}

          {testResult ? (
            <p
              className={cn(
                "rounded-md border px-3 py-2 text-xs tabular-nums",
                testResult.reachable
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300",
              )}
            >
              {testResult.message}
            </p>
          ) : null}

          <DialogFooter className="border-zinc-800 bg-zinc-900/50">
            <Button
              type="button"
              variant="outline"
              onClick={handleTestConnection}
              disabled={testingConnection}
              className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
            >
              {testingConnection ? <Loader2 className="size-3.5 animate-spin" /> : null}
              <span>Testar Conexão</span>
            </Button>
            <Button
              type="submit"
              className="bg-sky-500 font-medium text-zinc-950 hover:bg-sky-400"
            >
              Salvar Configuração
            </Button>
          </DialogFooter>
    </form>
  );
}
