import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { isOnboarded } from "@/lib/config";
import { waitingRequest } from "@/lib/linkRequests";
import ApproveDevice from "@/components/ApproveDevice";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in a TV" };

/** What a phone's camera opens from the QR on a TV's sign-in screen. */
export default function Page({ params }: { params: { id: string } }) {
  if (!isOnboarded()) redirect("/onboarding");
  const session = getSession();
  const r = waitingRequest(params.id);
  return (
    <ApproveDevice
      id={params.id}
      // Which TV asks is told only to someone who may approve it.
      device={r && session && !session.paired ? { name: r.device, ip: r.ip } : null}
      waiting={!!r}
      username={session && !session.paired ? session.username : null}
    />
  );
}
