// The letters of Game Nights this app was built with (npm run fonts puts them in assets/fonts). Anything else comes as a picture.
import list from '../../../../public/games/fonts/tv/tv.json';

export const FONTS = [...new Set(Object.values(list as Record<string, Record<string, string>>).flatMap(w => Object.values(w)))];
