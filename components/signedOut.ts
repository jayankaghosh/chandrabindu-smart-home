/** The live stream ended: if that is because this account was signed out or turned off, go to the sign-in page. */
export async function leaveIfSignedOut() {
  const res = await fetch("/api/favourites").catch(() => null);
  if (res?.status === 401) window.location.href = "/login";
}
