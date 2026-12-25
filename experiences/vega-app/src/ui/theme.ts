// Sleek colours, light and dark, from the Android app's SleekStyle.kt. Layout units are dp (960 x 540 on a 1080p TV).
import {createContext, useContext} from 'react';

export const Tw = {
  slate100: '#F1F5F9',
  slate200: '#E2E8F0',
  slate300: '#CBD5E1',
  slate400: '#94A3B8',
  slate500: '#64748B',
  slate700: '#334155',
  slate900: '#0F172A',
  brand400: '#818CF8',
  brand500: '#6366F1',
  amber300: '#FCD34D',
  rose400: '#FB7185',
  white: '#FFFFFF',
  black: '#000000',
};

export const FOCUS_RING = '#38BDF8';
export const SAFE = {h: 48, v: 27};

export type Sleek = {
  dark: boolean;
  bg: string;
  text: string;
  title: string;
  muted: string;
  faint: string;
  glassBg: string;
  glassBorder: string;
  primaryBg: string;
  primaryFg: string;
  ghostFg: string;
};

export const dark: Sleek = {
  dark: true,
  bg: '#0B0B0F',
  text: '#E7E7EA',
  title: Tw.slate100,
  muted: Tw.slate400,
  faint: Tw.slate500,
  glassBg: 'rgba(255,255,255,0.06)',
  glassBorder: 'rgba(255,255,255,0.10)',
  primaryBg: Tw.white,
  primaryFg: Tw.slate900,
  ghostFg: Tw.slate200,
};

export const light: Sleek = {
  dark: false,
  bg: '#EEF2F7',
  text: Tw.slate900,
  title: Tw.slate900,
  muted: Tw.slate500,
  faint: Tw.slate400,
  glassBg: 'rgba(255,255,255,0.45)',
  glassBorder: 'rgba(255,255,255,0.6)',
  primaryBg: Tw.brand500,
  primaryFg: Tw.white,
  ghostFg: Tw.slate700,
};

export const ThemeContext = createContext<Sleek>(dark);
export const useTheme = () => useContext(ThemeContext);
/** Switches between light and dark, and remembers it. */
export const SetThemeContext = createContext<(isDark: boolean) => void>(() => {});

/** True while a video plays: the picture is behind the app, so every screen up to the root goes transparent. */
export const VideoActiveContext = createContext(false);
export const useVideoActive = () => useContext(VideoActiveContext);
