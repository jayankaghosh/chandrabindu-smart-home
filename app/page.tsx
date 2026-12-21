import { redirect } from "next/navigation";
import { isOnboarded } from "@/lib/config";
import { getSession } from "@/lib/auth";
import HomeRoot from "@/components/HomeRoot";

export const dynamic = "force-dynamic";

export default function Page({ searchParams }: { searchParams: { drive?: string } }) {
  if (!isOnboarded()) redirect("/onboarding");
  const session = getSession();
  // Keep a Drive link through sign-in.
  if (!session) redirect(searchParams.drive ? `/login?drive=${encodeURIComponent(searchParams.drive)}` : "/login");
  return <HomeRoot role={session.role} username={session.username} />;
}
