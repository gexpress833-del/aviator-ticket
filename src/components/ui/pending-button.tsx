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
  ...props
}: PendingButtonProps) {
  const { pending } = useFormStatus();

  return (
    <Button disabled={pending || disabled} {...props}>
      {pending ? (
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
