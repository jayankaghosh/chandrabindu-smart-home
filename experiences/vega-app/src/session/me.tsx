// Who is watching, for the screens inside: their chosen name and picture, never the username.
import React, {createContext, useContext, useEffect, useState} from 'react';
import {Image, Platform, StyleSheet, Text, View} from 'react-native';
import {request} from '../api/hub';
import {Session} from '../api/types';
import type {Room} from '../shared';
import {useTvRoom} from '../home/tvRoom';
import {Tw} from '../ui/theme';
import type {AvatarChoice} from './useSession';

export type Me = {
  name: string;
  /** Its id, and where pictures are (`avatarUrl`). */
  avatar?: string;
  address: string;
  avatars: AvatarChoice[];
  error?: string;
  switchUser: () => void;
  /** False when the hub didn't take it; `error` then says why. */
  save: (more: {name?: string; avatar?: string}) => Promise<boolean>;
  clearError: () => void;
};

export const MeContext = createContext<Me>({name: '', address: '', avatars: [], switchUser: () => {}, save: async () => false, clearError: () => {}});
export const useMe = () => useContext(MeContext);

export const avatarUrl = (address: string, id?: string) => (id ? `${address}/avatars/${id}.png` : undefined);

/** A person's picture on the same quiet tile as everyone's, or their initial while there is none. */
export function Avatar({address, id, name, size}: {address: string; id?: string; name: string; size: number}) {
  const uri = avatarUrl(address, id);
  const [failed, setFailed] = useState<string>();
  return (
    <View aria-hidden style={[styles.tile, {width: size, height: size, borderRadius: size * 0.22}]}>
      {uri && failed !== uri ? (
        <Image accessible={false} source={{uri}} onError={() => setFailed(uri)} style={{width: size, height: size}} />
      ) : (
        <Text style={[styles.initial, {fontSize: size * 0.45}]}>{(name.trim()[0] ?? '?').toUpperCase()}</Text>
      )}
    </View>
  );
}

const SAY_AFTER_MS = 2000;
/** What the hub is told this TV is. */
export const tvModel = () => ['Fire TV', (Platform.constants as {Model?: string} | undefined)?.Model].filter(Boolean).join(' ');

/** Tells the hub which TV this is, so its person can tell it apart in their list of linked devices on the web. */
export function useDescribeTv({address, token, hubId}: Session, rooms: Room[]) {
  const [roomId] = useTvRoom(hubId);
  const known = rooms.length > 0;
  const room = rooms.find(r => r.id === roomId)?.name ?? '';
  useEffect(() => {
    if (!known) return;
    const t = setTimeout(() => {
      // Refused for a password sign-in from before, which is in no list.
      request(address, '/api/pairing/devices', {method: 'PUT', token, body: {client: 'vega-tv', model: tvModel(), room}}).catch(() => {});
    }, SAY_AFTER_MS);
    return () => clearTimeout(t);
  }, [address, token, known, room]);
}

const styles = StyleSheet.create({
  tile: {alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#5C6880'},
  initial: {color: Tw.white, fontWeight: '600'},
});
