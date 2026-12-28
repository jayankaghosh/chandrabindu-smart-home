// Lucide glyphs rendered once to white PNGs (assets/icons), tinted here.
import React from 'react';
import {Image} from 'react-native';

const GLYPHS = {
  'alarm-clock': require('../../assets/icons/alarm-clock.png'),
  'bar-chart-3': require('../../assets/icons/bar-chart-3.png'),
  bath: require('../../assets/icons/bath.png'),
  'bed-double': require('../../assets/icons/bed-double.png'),
  bluetooth: require('../../assets/icons/bluetooth.png'),
  captions: require('../../assets/icons/captions.png'),
  car: require('../../assets/icons/car.png'),
  check: require('../../assets/icons/check.png'),
  'chevron-right': require('../../assets/icons/chevron-right.png'),
  clock: require('../../assets/icons/clock.png'),
  'cooking-pot': require('../../assets/icons/cooking-pot.png'),
  'door-open': require('../../assets/icons/door-open.png'),
  fan: require('../../assets/icons/fan.png'),
  'fast-forward': require('../../assets/icons/fast-forward.png'),
  file: require('../../assets/icons/file.png'),
  'file-text': require('../../assets/icons/file-text.png'),
  film: require('../../assets/icons/film.png'),
  folder: require('../../assets/icons/folder.png'),
  gauge: require('../../assets/icons/gauge.png'),
  'hard-drive': require('../../assets/icons/hard-drive.png'),
  house: require('../../assets/icons/house.png'),
  image: require('../../assets/icons/image.png'),
  info: require('../../assets/icons/info.png'),
  laptop: require('../../assets/icons/laptop.png'),
  lightbulb: require('../../assets/icons/lightbulb.png'),
  list: require('../../assets/icons/list.png'),
  lock: require('../../assets/icons/lock.png'),
  music: require('../../assets/icons/music.png'),
  pause: require('../../assets/icons/pause.png'),
  play: require('../../assets/icons/play.png'),
  plug: require('../../assets/icons/plug.png'),
  power: require('../../assets/icons/power.png'),
  'power-off': require('../../assets/icons/power-off.png'),
  'refresh-cw': require('../../assets/icons/refresh-cw.png'),
  rewind: require('../../assets/icons/rewind.png'),
  'rotate-ccw': require('../../assets/icons/rotate-ccw.png'),
  search: require('../../assets/icons/search.png'),
  settings: require('../../assets/icons/settings.png'),
  'shield-check': require('../../assets/icons/shield-check.png'),
  'skip-forward': require('../../assets/icons/skip-forward.png'),
  sofa: require('../../assets/icons/sofa.png'),
  sparkles: require('../../assets/icons/sparkles.png'),
  star: require('../../assets/icons/star.png'),
  'thumbs-down': require('../../assets/icons/thumbs-down.png'),
  'thumbs-up': require('../../assets/icons/thumbs-up.png'),
  trees: require('../../assets/icons/trees.png'),
  tv: require('../../assets/icons/tv.png'),
  user: require('../../assets/icons/user.png'),
  utensils: require('../../assets/icons/utensils.png'),
  video: require('../../assets/icons/video.png'),
  'wand-sparkles': require('../../assets/icons/wand-sparkles.png'),
  'wifi-off': require('../../assets/icons/wifi-off.png'),
};

export type IconName = keyof typeof GLYPHS;

export const Icon = ({name, size = 24, color = '#FFFFFF'}: {name: IconName; size?: number; color?: string}) => (
  <Image accessible={false} aria-hidden source={GLYPHS[name]} style={{width: size, height: size, tintColor: color}} />
);
