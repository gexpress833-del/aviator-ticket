"use client";

import { LoaderCircle } from "lucide-react";
import { useFormStatus } from "react-dom";

export function PendingNativeButton({
  children,
  pendingLabel = "Chargement…",
  disabled,
  className,
  type = "submit",
  ...props
}: React.ComponentProps<"button"> & {
  pendingLabel?: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  const isPending = type === "submit" && pending;

  return (
    <button
      {...props}
      type={type}
      disabled={disabled || isPending}
      className={className}
    >
      {isPending ? (
        <span className="inline-flex items-center justify-center gap-2">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          {pendingLabel}
        </span>
      ) : (
        children
      )}
    </button>
  );
}
