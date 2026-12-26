// Hold Select on a film, series or episode: play it, or say whether you like it. Port of TvCardMenu in TvDrive.kt.
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {Trap} from '../home/TileMenu';
import {useArmed, useBack} from '../tv/keys';
import {Button} from '../ui/Button';
import {Tw} from '../ui/theme';
import {cardTitle, DriveCard} from './library';
import {episodeCode, episodeLabel} from './series';

type Props = {
  card: DriveCard;
  opener: 'hold' | 'menu';
  /** 1 liked, -1 disliked. */
  rating: number | undefined;
  onOpen: () => void;
  onRate: (rating: 1 | -1 | 0) => void;
  /** Set for a film or series in Continue watching. */
  onForget?: () => void;
  onClose: () => void;
};

export function CardMenu({card, opener, rating, onOpen, onRate, onForget, onClose}: Props) {
  const armed = useArmed(opener);
  useBack(() => {
    onClose();
    return true;
  }, true);
  const press = (f: () => void) => () => armed.current && f();
  const {series, episode, wanted, entry} = card;
  const info = episode ? `${episodeCode(episode)}, ${episodeLabel(episode)}` : wanted ? entry.description : null;
  return (
    <Trap>
      <View style={styles.scrim}>
        <View style={styles.card}>
          <Text style={styles.title} numberOfLines={2}>
            {cardTitle(card)}
          </Text>
          {info ? (
            <Text style={styles.info} numberOfLines={2}>
              {info}
            </Text>
          ) : null}
          <View style={styles.column}>
            {!wanted && <Button label={series && !episode ? 'Seasons and episodes' : 'Play'} icon={series && !episode ? 'list' : 'play'} ghost preferred onPress={press(onOpen)} />}
            <Button label={rating === 1 ? 'You like this. Take it back' : 'Like'} icon="thumbs-up" ghost={rating !== 1} preferred={wanted} onPress={press(() => onRate(rating === 1 ? 0 : 1))} />
            <Button label={rating === -1 ? 'Not for you. Take it back' : wanted ? 'Not for me' : 'Dislike'} icon="thumbs-down" ghost={rating !== -1} onPress={press(() => onRate(rating === -1 ? 0 : -1))} />
            {onForget && <Button label="Remove from Continue watching" icon="rotate-ccw" ghost onPress={press(onForget)} />}
            <Button label="Close" ghost onPress={press(onClose)} />
          </View>
        </View>
      </View>
    </Trap>
  );
}

const styles = StyleSheet.create({
  scrim: {flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)'},
  card: {width: 440, borderRadius: 20, padding: 28, backgroundColor: '#17171D'},
  title: {color: Tw.white, fontSize: 24, lineHeight: 29, fontWeight: '700'},
  info: {color: Tw.slate300, fontSize: 16, lineHeight: 21, marginTop: 4},
  column: {gap: 10, marginTop: 18},
});
