"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import { Input } from "@/components/ui/input";

type PasswordVisibilityInputProps = {
  id: string;
  name: string;
  autoComplete: string;
  className?: string;
  required?: boolean;
  minLength?: number;
  placeholder?: string;
};

export function PasswordVisibilityInput({
  id,
  name,
  autoComplete,
  className,
  required = true,
  minLength,
  placeholder,
}: PasswordVisibilityInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        className={`pr-12 ${className ?? ""}`}
        required={required}
        minLength={minLength}
        placeholder={placeholder}
      />
      <button
        type="button"
        aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
        className="absolute right-2 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-600"
      >
        {visible
          ? <EyeOff aria-hidden="true" className="size-4" />
          : <Eye aria-hidden="true" className="size-4" />}
      </button>
    </div>
  );
}
