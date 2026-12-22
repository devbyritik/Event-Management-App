// Profile picture UI shared by the Dashboard, Profile and Account Settings:
//  • <ProfileAvatar>         — the user's photo (users.photoURL), or their initial / initials
//                              when there is no photo or it can't be loaded.
//  • useProfilePhotoEditor() — upload / change / remove the photo. The new picture shows at
//                              once (the local file) and the profile is re-read right after
//                              saving, so every screen updates without waiting.
import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { useAuth } from '../context/Authcontext';
import { appAlert } from '../lib/dialog';
import { cleanPhotoUrl, pickProfilePhoto, removeProfilePhoto, uploadProfilePhoto } from '../lib/profilePhoto';

// Picture just uploaded on this device (shown until the saved profile catches up).
let localPreview = null; // { uid, uri, url }

export const initialsOf = (name, max = 2) => {
  const all = String(name || '?').trim().split(/\s+/).filter(Boolean);
  const p = all.filter((w) => !/^(dr|mr|mrs|ms|miss|prof|er)\.?$/i.test(w));
  const words = p.length ? p : all;
  const s = (words[0]?.[0] || '?') + (max > 1 && words.length > 1 ? words[words.length - 1][0] : '');
  return s.toUpperCase();
};

// The photo to show for this user right now.
export const photoUriOf = (user) => {
  if (!user?.uid) return null;
  if (localPreview?.uid === user.uid && (!user.photoURL || user.photoURL !== localPreview.url)) {
    // Still waiting for the profile to carry the new URL (or it was just removed).
    if (localPreview.uri) return localPreview.uri;
    if (localPreview.removed) return null;
  }
  return cleanPhotoUrl(user.photoURL);
};

export function ProfileAvatar({ user, size = 46, style, fallbackStyle, textStyle, maxInitials = 1 }) {
  const uri = photoUriOf(user);
  const [failedUri, setFailedUri] = useState(null);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (uri && failedUri !== uri) {
    return (
      <Image
        source={{ uri }}
        style={[round, style]}
        onError={(e) => {
          console.warn('Profile picture failed to load:', e?.nativeEvent?.error || e?.nativeEvent, uri);
          setFailedUri(uri);
        }}
      />
    );
  }
  return (
    <View style={[round, { alignItems: 'center', justifyContent: 'center' }, style, fallbackStyle]}>
      <Text style={textStyle}>{initialsOf(user?.fullName || 'User', maxInitials)}</Text>
    </View>
  );
}

const reasonOf = (e) => {
  const code = String(e?.code || '');
  if (code.startsWith('storage/unauthorized')) return 'Photo storage refused the upload. Publish the updated storage.rules in Firebase console → Storage → Rules.';
  if (code === 'permission-denied' || code === 'firestore/permission-denied') return 'Your profile could not be saved. Publish the updated firestore.rules in Firebase console → Firestore → Rules.';
  if (code.startsWith('storage/') && /quota|retry|network/i.test(code)) return 'The connection dropped while uploading. Please try again.';
  if (/selected picture/.test(String(e?.message || ''))) return e.message;
  return 'Could not upload your picture. Check your connection and try again.';
};

export function useProfilePhotoEditor() {
  const { user, refreshUserData } = useAuth();
  const [busy, setBusy] = useState(''); // '' | 'upload' | 'remove'
  const [, rerender] = useState(0);
  const hasPhoto = !!photoUriOf(user);

  const change = async () => {
    if (!user?.uid || busy) return;
    let uri;
    try {
      uri = await pickProfilePhoto();
    } catch (e) {
      console.error('Pick photo failed:', e);
      appAlert('Could not open your photos', 'Allow HeckFest to access your photos and try again.');
      return;
    }
    if (!uri) return;
    localPreview = { uid: user.uid, uri, url: null };
    rerender((n) => n + 1);
    setBusy('upload');
    try {
      const url = await uploadProfilePhoto(user, uri);
      localPreview = { uid: user.uid, uri, url };
      // The re-read profile carries the new photo → the local preview is no longer needed.
      if (await refreshUserData().then(() => true, () => false)) localPreview = null;
      appAlert('Profile picture updated', 'Your new picture now shows on your profile, the dashboard and your event ID cards.', undefined, { type: 'success' });
    } catch (e) {
      console.error('Profile picture upload failed:', e?.code, e);
      localPreview = null;
      appAlert('Upload failed', reasonOf(e));
    } finally {
      setBusy('');
      rerender((n) => n + 1);
    }
  };

  const remove = () => {
    if (!user?.uid || busy) return;
    appAlert('Remove profile picture?', 'Your initials will be shown instead, also on ID cards.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        setBusy('remove');
        try {
          await removeProfilePhoto(user);
          localPreview = { uid: user.uid, uri: null, url: null, removed: true };
          if (await refreshUserData().then(() => true, () => false)) localPreview = null;
        } catch (e) {
          console.error('Remove photo failed:', e?.code, e);
          appAlert('Error', 'Could not remove the picture. Please try again.');
        } finally {
          setBusy('');
          rerender((n) => n + 1);
        }
      } },
    ]);
  };

  // One tap on the avatar: change it, or remove it.
  const openMenu = () => {
    if (busy) return;
    if (!hasPhoto) { change(); return; }
    appAlert('Profile picture', 'Shown on your profile, the dashboard and your event ID cards.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: remove },
      { text: 'Change photo', onPress: change },
    ], { type: 'info' });
  };

  return { busy, hasPhoto, change, remove, openMenu };
}
