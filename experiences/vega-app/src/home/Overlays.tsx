// The house-wide overlays: app lock, setup gate and the protected-off alert. Port of SleekOverlays.kt.
import React, {useEffect, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {useBack, useKeepAwake} from '../tv/keys';
import {Button} from '../ui/Button';
import {Modal} from '../ui/Modal';
import {Tw, useTheme} from '../ui/theme';
import {houseBlocked, protectedOff} from './controls';
import {ListSheet} from './Sheets';
import type {ControlRef, House} from './Tile';

/** "Not now" lasts until the app is started again. */
let dismissed = false;

type Props = {house: House; /** A film, a song or a game isn't interrupted by the protected-off alert. */ busy: boolean; children: React.ReactNode};

/**
 * An overlay takes the place of the screens instead of lying on top, so nothing behind it can hold the
 * focus, hear a key or send a command. A playing film stops, with its position saved.
 */
export function HouseOverlays({house, busy, children}: Props) {
  const s = useTheme();
  const [over, setOver] = useState(dismissed);
  const [sending, setSending] = useState(0);
  const {rooms, statusByDevice, isAdmin} = house;
  const {refs, known} = protectedOff(rooms, statusByDevice);

  // The launch check ends once every protected switch has a value and none is off. A dead panel keeps it open.
  useEffect(() => {
    if (isAdmin && known && !refs.length && !sending) setOver(true);
  }, [isAdmin, known, refs.length, sending]);

  const turnOn = async (list: ControlRef[]) => {
    setSending(n => n + 1);
    await Promise.all(list.map(r => house.send(r.device.id, r.fn.code, true)));
    setSending(n => n - 1);
  };

  const alert = isAdmin && !over && !busy && !houseBlocked(house) && (refs.length > 0 || sending > 0);
  // It has to be seen, so the screensaver gives way to it.
  useKeepAwake(alert);

  let overlay: React.ReactNode = null;
  if (house.appLocked) overlay = <LockedOverlay house={house} />;
  else if (house.setupIncomplete) overlay = <SetupGate isAdmin={isAdmin} />;
  else if (alert)
    overlay = (
      <ProtectedOffAlert
        refs={refs}
        onTurnOn={turnOn}
        onClose={() => {
          dismissed = true;
          setOver(true);
        }}
      />
    );
  return overlay ? <View style={[styles.fill, {backgroundColor: s.bg}]}>{overlay}</View> : children;
}

const swallow = () => true;

function LockedOverlay({house}: {house: House}) {
  const [busy, setBusy] = useState(false);
  useBack(swallow, true);
  const lines = [
    'A runaway switch loop was detected and all control has been halted to protect your devices.',
    house.lockReason,
    house.isAdmin ? null : 'Ask an administrator to unlock the app.',
  ];
  return (
    <Modal title="APP IS LOCKED" message={lines.filter(Boolean).join('\n\n')}>
      {house.isAdmin && (
        <Button
          label="Unlock"
          preferred
          busy={busy}
          onPress={async () => {
            setBusy(true);
            await house.unlockApp();
            setBusy(false);
          }}
        />
      )}
    </Modal>
  );
}

/** The main switch is chosen on the phone or the web app, never here. */
function SetupGate({isAdmin}: {isAdmin: boolean}) {
  useBack(swallow, true);
  const message = "This home hasn't been fully set up yet. Please contact your administrator.";
  return <Modal title="Setup incomplete" message={isAdmin ? `${message}\n\nChoose the main switch on your phone or the web app.` : message} />;
}

function ProtectedOffAlert({refs, onTurnOn, onClose}: {refs: ControlRef[]; onTurnOn: (refs: ControlRef[]) => void; onClose: () => void}) {
  return (
    <ListSheet
      title={`Protected control${refs.length > 1 ? 's' : ''} off`}
      note="These should stay on."
      rows={refs.map(r => ({
        id: `${r.device.id}:${r.fn.code}`,
        title: r.fn.name,
        sub: r.device.name,
        noteColor: Tw.rose400,
        action: {label: 'Turn on', icon: 'power', onPress: () => onTurnOn([r])},
      }))}
      empty="Turning on…"
      allLabel="Turn all on"
      onAll={() => onTurnOn(refs)}
      closeLabel="Not now"
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({fill: {flex: 1}});
