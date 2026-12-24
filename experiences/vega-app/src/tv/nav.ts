// Back on the two sides of the TV app. Port of TvSides in the Android app's data/Tv.kt.

/** Drive: any page goes back to its Home, Home to the menu, the menu to the launcher. */
export function driveBack(menuFocused: boolean, atHome: boolean): 'toMenu' | 'toDriveHome' | 'toLauncher' {
  if (!atHome) return 'toDriveHome';
  return menuFocused ? 'toLauncher' : 'toMenu';
}

/** Home Control: the content goes to the rail, the rail to Home, Home to the launcher. */
export function homeBack(railFocused: boolean, atHome: boolean): 'toRail' | 'toHomeView' | 'toLauncher' {
  if (!railFocused) return 'toRail';
  return atHome ? 'toLauncher' : 'toHomeView';
}
