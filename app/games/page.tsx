import { headers } from "next/headers";
import { redirect } from "next/navigation";
import LanOnly from "@/components/drive/LanOnly";
import Host from "@/components/games/Host";
import { signInUrl } from "@/components/pages";
import { getSession } from "@/lib/auth";
import { getHouseName, isOnboarded } from "@/lib/config";
import { hubLanUrl, isHomeRequest } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Game Nights" };

export default function Page() {
  if (!isOnboarded()) redirect("/onboarding");
  if (!isHomeRequest({ headers: headers() })) {
    const lan = hubLanUrl();
    return <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center p-4"><LanOnly lanUrl={lan} href={lan ? `${lan.replace(/\/$/, "")}/games` : undefined} /></main>;
  }
  if (!getSession()) redirect(signInUrl("/games"));
  return <Host houseName={getHouseName()} />;
}
