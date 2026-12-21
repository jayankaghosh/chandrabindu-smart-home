// Browsers hide their LAN address behind a `.local` name that native WebRTC often can't
// resolve, so the hub adds a copy of each such candidate carrying the peer's real address.

export function lanCandidateCopy(candidate: string, ip: string): string | null {
  const p = candidate.split(" ");
  if (p.length < 8 || !p[0].startsWith("candidate:") || !p[4].toLowerCase().endsWith(".local")) return null;
  p[4] = ip;
  return p.join(" ");
}

export function injectLanCandidates(sdp: string, ip: string): string {
  return sdp
    .split("\n")
    .flatMap((line) => {
      const cr = line.endsWith("\r") ? "\r" : "";
      const body = cr ? line.slice(0, -1) : line;
      if (!body.startsWith("a=candidate:")) return [line];
      const copy = lanCandidateCopy(body.slice(2), ip);
      return copy ? [line, `a=${copy}${cr}`] : [line];
    })
    .join("\n");
}
