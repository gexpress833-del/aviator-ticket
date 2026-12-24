"use client";

import { Html5Qrcode } from "html5-qrcode";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  resolveTicket,
  verifyScannedTicket,
  type ScanResolvedTicket,
} from "@/app/scan/actions";

type ScanResult =
  | { type: "valid"; ticket: ScanResolvedTicket }
  | { type: "invalid"; ticket: ScanResolvedTicket }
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
  const [cameraStarted, setCameraStarted] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [recentScans, setRecentScans] = useState<SessionScan[]>([]);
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
    if (!input || processing) return;

    const now = Date.now();
    if (
      input === lastInputRef.current &&
      now - lastInputTimeRef.current < 2500
    ) {
      return;
    }

    lastInputRef.current = input;
    lastInputTimeRef.current = now;
    setProcessing(true);

    try {
      let qrToken = input;

      try {
        const url = new URL(input);
        qrToken = url.searchParams.get("token") ?? input;
      } catch {
        qrToken = input;
      }

      if (
        !qrToken.includes("/") &&
        qrToken.toUpperCase().startsWith("AVI-")
      ) {
        const resolution = await resolveTicket(qrToken);
        qrToken = resolution.ticket.qr_token ?? qrToken;

        if (!resolution.ticket.found) {
          setResult({ type: "not_found" });
          addRecentScan(qrToken, "invalid");
          return;
        }
      }

      const verification = await verifyScannedTicket(qrToken);

      if (verification.outcome === "valid") {
        const ticket = verification.ticket;
        setResult({ type: "valid", ticket });
        addRecentScan(ticket.ticket_code ?? qrToken, "valid");
      } else if (verification.outcome === "not_found") {
        setResult({ type: "not_found" });
        addRecentScan(qrToken, "invalid");
      } else {
        setResult({ type: "invalid", ticket: verification.ticket });
        addRecentScan(
          verification.ticket.ticket_code ?? qrToken,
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
              <Label htmlFor="manual-ticket-code">Code billet ou URL QR</Label>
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
            <dt>Acheteur</dt>
            <dd>{ticket.buyer_name ?? "-"}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>Catégorie</dt>
            <dd>{ticket.tier_name ?? "-"}</dd>
          </div>
        </dl>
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
              ? "Paiement ou vente non confirmé."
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
