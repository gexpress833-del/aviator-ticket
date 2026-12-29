"use client";

import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

type PendingButtonProps = React.ComponentProps<typeof Button> & {
  pendingLabel?: React.ReactNode;
};

export function PendingButton({
  children,
  pendingLabel,
  disabled,
  type,
  ...props
}: PendingButtonProps) {
  const { pending } = useFormStatus();
  const isPending = type === "submit" && pending;

  return (
    <Button disabled={isPending || disabled} pendingLabel={pendingLabel} type={type} {...props}>
      {isPending ? (
        <>
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          {pendingLabel ?? "Chargement…"}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

export function LoadingSpinner({
  className = "size-4",
}: {
  className?: string;
}) {
  return (
    <LoaderCircle
      aria-hidden="true"
      className={`${className} animate-spin`}
    />
  );
}
