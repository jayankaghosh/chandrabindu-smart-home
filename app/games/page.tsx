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
    // Its own dark page: this look has no background, and a device set to dark writes in white.
    return <main className="dark flex min-h-screen flex-col items-center justify-center bg-[#2b1a78] p-4 [&>*]:w-full [&>*]:max-w-xl"><LanOnly lanUrl={lan} href={lan ? `${lan.replace(/\/$/, "")}/games` : undefined} /></main>;
  }
  if (!getSession()) redirect(signInUrl("/games"));
  return <Host houseName={getHouseName()} />;
}
