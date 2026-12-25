import { notFound, redirect } from "next/navigation";
import { getHouseName, isOnboarded } from "@/lib/config";
import { driveRoot } from "@/lib/drive";
import { getSession } from "@/lib/auth";
import HomeRoot from "@/components/HomeRoot";
import { parseDriveLink } from "@/components/drive/driveApi";
import { driveUrl, readPlace, signInUrl } from "@/components/pages";

export const dynamic = "force-dynamic";

// Every page of the home experience: the address says which one shows (components/pages.ts).
export default function Page({ params, searchParams }: { params: { path?: string[] }; searchParams: Record<string, string | string[] | undefined> }) {
  const pathname = `/${(params.path ?? []).join("/")}`;
  if (!readPlace(pathname)) notFound();
  if (!isOnboarded()) redirect("/onboarding");
  const one = (k: string) => (typeof searchParams[k] === "string" ? (searchParams[k] as string) : null);
  // Links made for the home Wi-Fi, and by the Mac app: ?drive=<scope>:<folder>.
  const link = parseDriveLink(one("drive"));
  if (link) redirect(driveUrl(link.scope, link.path));
  const session = getSession();
  if (!session) {
    const v = one("v");
    redirect(signInUrl(pathname + (v === null ? "" : `?${new URLSearchParams({ v })}`)));
  }
  return <HomeRoot role={session.role} username={session.username} houseName={getHouseName()} driveOn={!!driveRoot()} />;
}
