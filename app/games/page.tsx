import { redirect } from "next/navigation";
import Host from "@/components/games/Host";
import { signInUrl } from "@/components/pages";
import { getSession } from "@/lib/auth";
import { getHouseName, isOnboarded } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Game Nights" };

export default function Page() {
  if (!isOnboarded()) redirect("/onboarding");
  if (!getSession()) redirect(signInUrl("/games"));
  return <Host houseName={getHouseName()} />;
}
