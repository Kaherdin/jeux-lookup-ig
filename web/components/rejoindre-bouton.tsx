"use client";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { accepterInvitation } from "@/app/actions/invitations";
import { Button } from "@/components/ui/button";

export function RejoindreBouton({ jeton }: { jeton: string }) {
  const router = useRouter();
  const action = useAction(accepterInvitation, {
    onSuccess: ({ data }) => {
      toast.success(data?.deja ? "Tu faisais déjà partie de la liste." : "Bienvenue dans la liste !");
      if (data?.slug) router.push(`/l/${data.slug}`);
    },
    onError: ({ error }) => toast.error(error.serverError ?? "Impossible de rejoindre la liste."),
  });
  return (
    <Button size="lg" disabled={action.isPending} onClick={() => action.execute({ jeton })}>
      {action.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Rejoindre la liste
    </Button>
  );
}
