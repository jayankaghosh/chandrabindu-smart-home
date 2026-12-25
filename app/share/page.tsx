import { getSession } from "@/lib/auth";
import NearbyShare from "@/components/share/NearbyShare";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nearby Share" };

// Open to guests on the home Wi-Fi: no sign-in redirect. A session, when there is one, names the peer.
export default function Page() {
  return (
    <main className="mx-auto min-h-screen max-w-xl p-4 pt-10">
      <h1 className="mb-6 text-center text-2xl font-semibold text-slate-900 dark:text-white">Nearby Share</h1>
      <NearbyShare account={getSession()?.username ?? null} />
    </main>
  );
}
