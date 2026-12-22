// Back on the two sides of the TV app. Port of TvSides in the Android app's data/Tv.kt.

/** Drive: close the search, then clear its results, then go up to the top bar, then to the launcher. */
export function driveBack(searching: boolean, hasQuery: boolean, topFocused: boolean): 'closeSearch' | 'clearQuery' | 'toTop' | 'toLauncher' {
  if (searching) return 'closeSearch';
  if (hasQuery) return 'clearQuery';
  return topFocused ? 'toLauncher' : 'toTop';
}

/** Home Control: the content goes to the rail, the rail to Home, Home to the launcher. */
export function homeBack(railFocused: boolean, atHome: boolean): 'toRail' | 'toHomeView' | 'toLauncher' {
  if (!railFocused) return 'toRail';
  return atHome ? 'toLauncher' : 'toHomeView';
}
