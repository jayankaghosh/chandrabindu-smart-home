import { redirect } from "next/navigation";
import { isOnboarded } from "@/lib/config";
import { hasValidSession } from "@/lib/auth";
import LoginForm from "@/components/LoginForm";
import { safeNext } from "@/components/pages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default function Page({ searchParams }: { searchParams: { next?: string | string[] } }) {
  const next = safeNext(typeof searchParams.next === "string" ? searchParams.next : null);
  if (!isOnboarded()) redirect("/onboarding");
  if (hasValidSession()) redirect(next);
  return <LoginForm next={next} />;
}
