"use client";

import { Html5Qrcode } from "html5-qrcode";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getScanStates,
  verifyScannedTicket,
  type ScanEventState,
  type TicketScanResponse,
} from "@/app/scan/actions";

type ScanResult =
  | { type: "valid"; ticket: TicketScanResponse }
  | { type: "invalid"; ticket: TicketScanResponse }
  | { type: "scan_locked"; ticket: TicketScanResponse }
  | { type: "not_found" }
  | { type: "network"; message: string };

type SessionScan = {
  id: string;
  code: string;
  type: "valid" | "invalid";
  time: string;
};

export function TicketScanner() {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const processingRef = useRef(false);
  const [cameraStarted, setCameraStarted] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [recentScans, setRecentScans] = useState<SessionScan[]>([]);
  const [scanStates, setScanStates] = useState<ScanEventState[]>([]);
  const [scanStateLoading, setScanStateLoading] = useState(true);
  const [scanStateError, setScanStateError] = useState<string | null>(null);
  const lastInputRef = useRef("");
  const lastInputTimeRef = useRef(0);

  function addRecentScan(
    code: string,
    type: "valid" | "invalid",
  ) {
    const entry: SessionScan = {
      id: crypto.randomUUID(),
      code,
      type,
      time: new Date().toLocaleTimeString("fr-FR"),
    };
    setRecentScans((items) => [entry, ...items].slice(0, 10));
  }

  async function verifyInput(rawInput: string) {
    const input = rawInput.trim();
    if (!input || processingRef.current) return;

    const now = Date.now();
    if (
      input === lastInputRef.current &&
      now - lastInputTimeRef.current < 2500
    ) {
      return;
    }

    lastInputRef.current = input;
    lastInputTimeRef.current = now;
    processingRef.current = true;
    setProcessing(true);

    try {
      const verification = await verifyScannedTicket(input);
      const eventId = verification.event_id;
      if (eventId) {
        setScanStates((states) => {
          const eventState: ScanEventState = {
            event_id: eventId,
            event_name: verification.event_name ?? "Événement",
            scan_enabled: verification.scan_enabled === true,
          };
          const existingIndex = states.findIndex(
            (state) => state.event_id === eventState.event_id,
          );
          if (existingIndex < 0) return [eventState, ...states];

          return states.map((state, index) =>
            index === existingIndex ? eventState : state
          );
        });
      }

      if (verification.outcome === "valid") {
        setResult({ type: "valid", ticket: verification });
        addRecentScan(verification.ticket_code ?? input, "valid");
      } else if (verification.outcome === "not_found") {
        setResult({ type: "not_found" });
        addRecentScan(input, "invalid");
      } else if (verification.outcome === "scan_locked") {
        setResult({ type: "scan_locked", ticket: verification });
        addRecentScan(verification.ticket_code ?? input, "invalid");
      } else {
        setResult({ type: "invalid", ticket: verification });
        addRecentScan(
          verification.ticket_code ?? input,
          "invalid",
        );
      }
    } catch (error) {
      setResult({
        type: "network",
        message:
          error instanceof Error
            ? error.message
            : "Connexion indisponible. Réessayez.",
      });
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  }

  async function startCamera() {
    if (cameraStarted) return;

    try {
      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode("ticket-qr-reader");
      }

      await scannerRef.current.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: { width: 240, height: 240 },
        },
        (decodedText) => {
          void verifyInput(decodedText);
        },
        () => undefined,
      );
      setCameraStarted(true);
    } catch (error) {
      setResult({
        type: "network",
        message:
          error instanceof Error
            ? "Caméra indisponible. Utilisez la saisie manuelle."
            : "Caméra indisponible. Utilisez la saisie manuelle.",
      });
    }
  }

  async function stopCamera() {
    if (!scannerRef.current || !cameraStarted) return;
    await scannerRef.current.stop();
    setCameraStarted(false);
  }

  useEffect(() => {
    return () => {
      if (scannerRef.current?.isScanning) {
        void scannerRef.current.stop();
      }
    };
  }, []);

  useEffect(() => {
    let disposed = false;

    async function refreshScanStates() {
      try {
        const states = await getScanStates();
        if (!disposed) {
          setScanStates(states);
          setScanStateError(null);
        }
      } catch (error) {
        if (!disposed) {
          setScanStateError(
            error instanceof Error
              ? error.message
              : "Impossible de charger l'état du scan.",
          );
        }
      } finally {
        if (!disposed) setScanStateLoading(false);
      }
    }

    void refreshScanStates();
    const timer = window.setInterval(() => {
      void refreshScanStates();
    }, 15_000);

    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <CardShell>
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-muted-foreground">
                Contrôle des billets
              </p>
              <h1 className="text-2xl font-bold">Scanner d&apos;entrée</h1>
            </div>
            <Badge variant="secondary">{recentScans.length} cette session</Badge>
          </div>

          <section
            aria-label="État du verrouillage des événements"
            className="rounded-xl border bg-zinc-50 p-3"
            aria-live="polite"
          >
            <h2 className="text-sm font-semibold">État du scan</h2>
            {scanStateLoading ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Chargement de l&apos;état…
              </p>
            ) : scanStateError ? (
              <p className="mt-2 text-sm text-red-700" role="alert">
                {scanStateError} Le serveur refusera toute validation si le
                verrouillage ne peut pas être confirmé.
              </p>
            ) : scanStates.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Aucun événement publié à contrôler.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {scanStates.map((event) => (
                  <li
                    key={event.event_id}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="truncate">{event.event_name}</span>
                    <Badge
                      variant={event.scan_enabled ? "default" : "destructive"}
                      className={
                        event.scan_enabled
                          ? "bg-emerald-700"
                          : undefined
                      }
                    >
                      {event.scan_enabled ? "Ouvert" : "Verrouillé"}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div
            id="ticket-qr-reader"
            className="mx-auto min-h-64 w-full max-w-md overflow-hidden rounded-xl border bg-black"
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Button type="button" onClick={() => void startCamera()}>
              Activer la caméra
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void stopCamera()}
              disabled={!cameraStarted}
            >
              Arrêter la caméra
            </Button>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void verifyInput(manualCode);
            }}
            className="grid gap-3"
          >
            <div className="grid gap-2">
              <Label htmlFor="manual-ticket-code">
                Code unique AVI-… ou contenu du QR
              </Label>
              <Input
                id="manual-ticket-code"
                value={manualCode}
                onChange={(event) => setManualCode(event.target.value)}
                placeholder="AVI-..."
                autoCapitalize="characters"
              />
            </div>
            <Button type="submit" variant="secondary" disabled={processing}>
              Vérifier manuellement
            </Button>
          </form>
        </div>
      </CardShell>

      {result ? <ScanFeedback result={result} /> : null}

      {recentScans.length > 0 ? (
        <CardShell>
          <h2 className="mb-3 font-semibold">Derniers billets scannés</h2>
          <div className="space-y-2">
            {recentScans.map((scan) => (
              <div
                key={scan.id}
                className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
              >
                <span className="font-mono">{scan.code}</span>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={scan.type === "valid" ? "default" : "destructive"}
                  >
                    {scan.type === "valid" ? "Valide" : "Refusé"}
                  </Badge>
                  <time className="text-xs text-muted-foreground">
                    {scan.time}
                  </time>
                </div>
              </div>
            ))}
          </div>
        </CardShell>
      ) : null}
    </div>
  );
}

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card p-4 text-card-foreground shadow-sm sm:p-5">
      {children}
    </section>
  );
}

function ScanFeedback({ result }: { result: ScanResult }) {
  if (result.type === "valid") {
    const ticket = result.ticket;
    return (
      <section
        className="rounded-2xl border-2 border-emerald-500 bg-emerald-600 p-5 text-white"
        role="status"
      >
        <p className="text-2xl font-bold">ENTRÉE AUTORISÉE</p>
        <dl className="mt-4 grid gap-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt>Code</dt>
            <dd className="font-mono font-bold">{ticket.ticket_code}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>Événement</dt>
            <dd>{ticket.event_name ?? "-"}</dd>
          </div>
        </dl>
      </section>
    );
  }

  if (result.type === "scan_locked") {
    return (
      <section
        className="rounded-2xl border-2 border-red-500 bg-red-600 p-5 text-white"
        role="alert"
      >
        <p className="text-2xl font-bold">SCAN VERROUILLÉ</p>
        <p className="mt-2 text-sm">
          {result.ticket.event_name ?? "Cet événement"} n&apos;autorise pas les
          entrées pour le moment. Le billet reste inchangé.
        </p>
      </section>
    );
  }

  if (result.type === "invalid") {
    const ticket = result.ticket;
    const usedTime = ticket.used_at
      ? new Date(ticket.used_at).toLocaleString("fr-FR")
      : null;

    return (
      <section
        className="rounded-2xl border-2 border-red-500 bg-red-600 p-5 text-white"
        role="alert"
      >
        <p className="text-2xl font-bold">BILLET REFUSÉ</p>
        <p className="mt-2 text-sm">
          {ticket.status === "used"
            ? `Déjà utilisé${usedTime ? ` à ${usedTime}` : ""}.`
            : ticket.status === "pending"
              ? "Paiement non confirmé."
              : ticket.status === "cancelled"
                ? "Billet annulé."
                : ticket.status === "refunded"
                  ? "Billet remboursé."
                  : "Billet non valide."}
        </p>
      </section>
    );
  }

  if (result.type === "not_found") {
    return (
      <section
        className="rounded-2xl border-2 border-red-500 bg-red-600 p-5 text-white"
        role="alert"
      >
        <p className="text-2xl font-bold">BILLET INTROUVABLE</p>
      </section>
    );
  }

  return (
    <section
      className="rounded-2xl border-2 border-amber-500 bg-amber-100 p-5 text-amber-950"
      role="alert"
    >
      <p className="text-xl font-bold">ERREUR DE CONNEXION</p>
      <p className="mt-2 text-sm">{result.message} Ne validez pas le billet.</p>
    </section>
  );
}
