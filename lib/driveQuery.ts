import type { DriveKind } from "./drivePaths.ts";

const KINDS = ["folder", "image", "video", "audio", "pdf", "text", "other"];

export const parseKind = (v: string | null): DriveKind | undefined => (v && KINDS.includes(v) ? (v as DriveKind) : undefined);
