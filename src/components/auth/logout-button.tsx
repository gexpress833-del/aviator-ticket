import { Button } from "@/components/ui/button";

export function LogoutButton({ className }: { className?: string }) {
  return (
    <form action="/auth/signout" method="post">
      <Button type="submit" variant="outline" className={className}>
        Se déconnecter
      </Button>
    </form>
  );
}
