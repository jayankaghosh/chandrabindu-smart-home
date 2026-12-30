import Phone from "@/components/games/Phone";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join the game" };

// Open to guests on the home Wi-Fi: no sign-in. It reaches the games and nothing else in the house.
export default function Page() {
  return <Phone />;
}
