import Image from "next/image";
import Link from "next/link";

import type { ProfileRole } from "@/lib/auth/guards";
import { profileRoleLabels } from "@/lib/auth/profile-meta";

type UserProfileLinkProps = {
  displayName: string | null;
  email: string | null;
  role: ProfileRole;
  avatarUrl?: string | null;
};

export function UserProfileLink({
  displayName,
  email,
  role,
  avatarUrl = null,
}: UserProfileLinkProps) {
  const profileName = displayName?.trim() || email?.split("@")[0] || "Mon profil";
  const initials = profileName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <Link
      href="/profile"
      aria-label={`Ouvrir le profil de ${profileName}`}
      className="inline-flex shrink-0 items-center gap-2 rounded-full border border-zinc-200 bg-white py-1.5 pl-1.5 pr-3 text-zinc-900 shadow-sm transition hover:border-zinc-300 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
    >
      {avatarUrl ? (
        <Image
          src={avatarUrl}
          alt=""
          width={36}
          height={36}
          unoptimized
          className="size-9 shrink-0 rounded-full border border-zinc-200 object-cover"
        />
      ) : (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-red-600 text-xs font-black text-zinc-950">
          {initials || profileRoleLabels[role].charAt(0)}
        </span>
      )}
      <span className="hidden max-w-36 text-left sm:block">
        <span className="block truncate text-xs font-bold">{profileName}</span>
        <span className="mt-0.5 block text-[10px] font-medium text-zinc-500">
          {profileRoleLabels[role]}
        </span>
      </span>
    </Link>
  );
}
