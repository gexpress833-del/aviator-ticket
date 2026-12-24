import { requireRole } from "@/lib/auth/guards";
import { TicketScanner } from "@/components/scan/ticket-scanner";

export const instant = false;

export default async function ScanPage() {
  await requireRole(["verificateur", "admin"]);

  return <TicketScanner />;
}