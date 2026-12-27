export const terminalPaymentStates = [
  "success",
  "failed",
  "expired",
  "cancelled",
] as const;

export type TerminalPaymentState = (typeof terminalPaymentStates)[number];

export function isTerminalPaymentState(
  state: string,
): state is TerminalPaymentState {
  return terminalPaymentStates.includes(state as TerminalPaymentState);
}

export function terminalStateConflict(
  existing: string,
  incoming: string,
) {
  if (!isTerminalPaymentState(existing)) return false;
  if (existing === "success") return incoming !== "success";
  return incoming !== existing;
}
