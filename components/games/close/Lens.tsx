/* eslint-disable @next/next/no-img-element */
/** The magnifying glass with a piece of a picture in it. The pieces are numbered, so their address says nothing. */
export const Lens = ({ photo, level, z }: { photo: number; level: number; z: number }) => (
  <div className="cl-lens" style={{ width: z, height: z }}><img className="in" src={`/games/close/p/${photo}-${level}.webp`} alt="A piece of a picture" /><img className="rim" src="/games/close/ring.webp" alt="" /></div>
);
