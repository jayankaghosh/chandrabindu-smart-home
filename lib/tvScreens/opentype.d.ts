declare module "opentype.js" {
  export interface Font { unitsPerEm: number; tables: { hhea: { ascender: number; descender: number } }; getAdvanceWidth(t: string, size: number): number; getPath(t: string, x: number, y: number, size: number, o?: { letterSpacing?: number }): { toPathData(digits: number): string } }
  export function parse(b: ArrayBuffer): Font;
}
