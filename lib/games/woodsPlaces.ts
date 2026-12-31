/** Where one can hide in Something in the woods. A game uses as many of each area as the group needs (woods.ts). */
export type Area = "water" | "camp" | "village" | "deep";
export const AREAS: Record<Area, { name: string; near: string }> = {
  water: { name: "The lake", near: "down by the lake" }, camp: { name: "The camp", near: "around the camp" },
  village: { name: "The old village", near: "in the old village" }, deep: { name: "The deep woods", near: "in the deep woods" },
};
export const PLACES: { id: string; name: string; area: Area }[] = [
  { id: "boat", name: "Boat", area: "water" }, { id: "bridge", name: "Bridge", area: "water" }, { id: "pier", name: "Pier", area: "water" },
  { id: "reeds", name: "Reeds", area: "water" }, { id: "lighthouse", name: "Lighthouse", area: "water" }, { id: "barrel", name: "Barrel", area: "water" },
  { id: "tent", name: "Tent", area: "camp" }, { id: "car", name: "Old car", area: "camp" }, { id: "caravan", name: "Caravan", area: "camp" },
  { id: "logs", name: "Log pile", area: "camp" }, { id: "table", name: "Picnic table", area: "camp" }, { id: "hammock", name: "Hammock", area: "camp" },
  { id: "cabin", name: "Cabin", area: "village" }, { id: "well", name: "Well", area: "village" }, { id: "barn", name: "Barn", area: "village" },
  { id: "graveyard", name: "Graveyard", area: "village" }, { id: "windmill", name: "Windmill", area: "village" }, { id: "tower", name: "Bell tower", area: "village" },
  { id: "cave", name: "Cave", area: "deep" }, { id: "tree", name: "Hollow tree", area: "deep" }, { id: "treehouse", name: "Tree house", area: "deep" },
  { id: "mushroom", name: "Giant mushroom", area: "deep" }, { id: "rocks", name: "Rocks", area: "deep" }, { id: "bush", name: "Bramble bush", area: "deep" },
];
/** How far into a look (0 to 1) the TV shows what was behind it, and is heard to. */
export const SEEN = 0.55;
export const placeName = (id: string) => PLACES.find((p) => p.id === id)?.name ?? "";
