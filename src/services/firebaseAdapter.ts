import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { signInWithPopup, signOut } from 'firebase/auth';
import { DISCOVERY_PROFILES } from '../data/seedProfiles';
import type {
  ChatMessage,
  DiscoveryProfile,
  EncounterPreferences,
  MatchRecord,
  MessageLocation,
  MessageType,
  PermissionConsent,
  PrivacySettings,
  SwipeAction,
  UserAccount,
  UserProfile,
} from '../types/app';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebaseClient';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function defaultAccountShell(uid: string, email: string | null, displayName: string | null): UserAccount {
  return {
    id: uid,
    authProvider: 'firebase',
    contactMethod: 'google',
    contactValue: email ?? 'Compte Google',
    passwordHash: '',
    isVerified: true,
    createdAt: new Date().toISOString(),
    onboardingCompleted: false,
    profile: {
      firstName: displayName ? displayName.split(' ')[0].slice(0, 30) : '',
      birthdate: '',
      age: 0,
      gender: 'femme',
      city: '',
      bio: '',
      interests: [],
      photos: [],
    },
    preferences: {
      seeking: ['tous'],
      ageMin: 22,
      ageMax: 42,
      maxDistanceKm: 35,
      intent: 'serieuse',
    },
    permissions: {
      locationGranted: false,
      locationSkipped: false,
      notificationsGranted: false,
      notificationsSkipped: false,
    },
    privacy: {
      showGenderOnProfile: true,
      showApproximateDistance: true,
      pauseDiscovery: false,
      hideFromSearchByCity: false,
    },
  };
}

function isProfileCompleteForFirestore(account: UserAccount): boolean {
  return (
    account.profile.age >= 18 &&
    account.profile.firstName.trim().length >= 2 &&
    account.profile.city.trim().length >= 2 &&
    account.profile.bio.trim().length >= 20 &&
    account.profile.interests.length >= 3 &&
    account.profile.photos.some((p) => p.isVisible)
  );
}

export async function signInWithGoogleFirebase(): Promise<
  { ok: true; account: UserAccount } | { ok: false; error: string }
> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const fbUser = cred.user;
    if (!fbUser.emailVerified) {
      return {
        ok: false,
        error: 'Votre adresse e-mail Google doit être vérifiée pour continuer.',
      };
    }
    const account = await loadOrInitializeFirebaseAccount(
      fbUser.uid,
      fbUser.email,
      fbUser.displayName,
    );
    return { ok: true, account };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('popup-closed-by-user')) {
      return { ok: false, error: 'Fenêtre de connexion fermée avant la fin.' };
    }
    if (msg.includes('popup-blocked')) {
      return {
        ok: false,
        error: 'La fenêtre de connexion a été bloquée par le navigateur. Autorisez les pop-ups.',
      };
    }
    return { ok: false, error: 'Connexion Google impossible pour le moment. Réessayez.' };
  }
}

export async function loadOrInitializeFirebaseAccount(
  uid: string,
  email: string | null,
  displayName: string | null,
): Promise<UserAccount> {
  const userPath = `users/${uid}`;
  const profilePath = `profiles/${uid}`;
  let userSnap;
  try {
    userSnap = await getDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  let profileSnap;
  try {
    profileSnap = await getDoc(doc(db, 'profiles', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  if (!userSnap.exists()) {
    const fresh = defaultAccountShell(uid, email, displayName);
    const payload: Record<string, unknown> = {
      uid,
      onboardingCompleted: false,
      preferences: fresh.preferences,
      permissions: fresh.permissions,
      privacy: fresh.privacy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (email) payload.email = email.slice(0, 160);
    try {
      await setDoc(doc(db, 'users', uid), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
    return fresh;
  }

  const uData = userSnap.data();
  const base = defaultAccountShell(uid, (uData.email as string) || email, displayName);
  const pData = profileSnap.exists() ? profileSnap.data() : null;

  const photoUrls = Array.isArray(pData?.photoUrls) ? (pData.photoUrls as string[]) : [];

  return {
    ...base,
    id: uid,
    authProvider: 'firebase',
    contactValue: (uData.email as string) || email || 'Compte Google',
    onboardingCompleted: Boolean(uData.onboardingCompleted),
    createdAt: toIso(uData.createdAt),
    preferences: (uData.preferences as EncounterPreferences) ?? base.preferences,
    permissions: (uData.permissions as PermissionConsent) ?? base.permissions,
    privacy: (uData.privacy as PrivacySettings) ?? base.privacy,
    profile: {
      firstName: (pData?.firstName as string) || base.profile.firstName,
      birthdate: (uData.birthdate as string) || '',
      age: typeof uData.age === 'number' ? uData.age : 0,
      gender: (pData?.gender as UserProfile['gender']) || 'femme',
      customGender: (pData?.customGender as string) || undefined,
      city: (pData?.city as string) || '',
      bio: (pData?.bio as string) || '',
      interests: Array.isArray(pData?.interests) ? (pData.interests as string[]) : [],
      photos: photoUrls.map((url, idx) => ({
        id: `fb_photo_${idx}`,
        url,
        isPrimary: idx === 0,
        isVisible: true,
        source: 'upload' as const,
      })),
      profession: (pData?.profession as string) || undefined,
      languages: (pData?.languages as string) || undefined,
      promptAnswer: (pData?.promptAnswer as string) || undefined,
    },
  };
}

export async function syncFirebasePrivateUser(account: UserAccount): Promise<void> {
  const uid = account.id;
  const userPath = `users/${uid}`;
  const updateData: Record<string, unknown> = {
    onboardingCompleted: account.onboardingCompleted,
    preferences: account.preferences,
    permissions: account.permissions,
    privacy: account.privacy,
    updatedAt: serverTimestamp(),
  };
  if (account.contactValue && account.contactValue.includes('@')) {
    updateData.email = account.contactValue.slice(0, 160);
  }
  if (account.profile.birthdate) {
    updateData.birthdate = account.profile.birthdate;
  }
  if (account.profile.age >= 18) {
    updateData.age = account.profile.age;
  }
  try {
    await updateDoc(doc(db, 'users', uid), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function syncFirebasePublicProfile(account: UserAccount): Promise<void> {
  if (account.profile.age < 18) return;
  const uid = account.id;
  const profilePath = `profiles/${uid}`;

  const visiblePhotos = account.profile.photos
    .filter((p) => p.isVisible && p.url.length <= 215000)
    .sort((a, b) => (a.isPrimary === b.isPrimary ? 0 : a.isPrimary ? -1 : 1))
    .slice(0, 4)
    .map((p) => p.url);

  const payload: Record<string, unknown> = {
    uid,
    firstName: (account.profile.firstName.trim() || 'Membre').slice(0, 40),
    age: account.profile.age,
    gender: account.profile.gender,
    showGenderOnProfile: account.privacy.showGenderOnProfile,
    city: (account.profile.city.trim() || 'France').slice(0, 60),
    bio: account.profile.bio.trim().slice(0, 350),
    interests: account.profile.interests.slice(0, 10),
    photoUrls: visiblePhotos,
    intent: account.preferences.intent,
    isPaused: account.privacy.pauseDiscovery,
    isComplete: isProfileCompleteForFirestore(account),
    updatedAt: serverTimestamp(),
  };

  if (account.profile.gender === 'personnalise' && account.profile.customGender?.trim()) {
    payload.customGender = account.profile.customGender.trim().slice(0, 40);
  }
  if (account.profile.profession?.trim()) {
    payload.profession = account.profile.profession.trim().slice(0, 60);
  }
  if (account.profile.languages?.trim()) {
    payload.languages = account.profile.languages.trim().slice(0, 60);
  }
  if (account.profile.promptAnswer?.trim()) {
    payload.promptAnswer = account.profile.promptAnswer.trim().slice(0, 160);
  }

  try {
    await setDoc(doc(db, 'profiles', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export async function fetchFirebaseDiscoveryProfiles(
  account: UserAccount,
): Promise<DiscoveryProfile[]> {
  const uid = account.id;

  // 1. Fetch existing swipes from me
  let swipedToUids = new Set<string>();
  try {
    const mySwipesSnap = await getDocs(
      query(collection(db, 'swipes'), where('fromUid', '==', uid), limit(200)),
    );
    swipedToUids = new Set(mySwipesSnap.docs.map((d) => String(d.data().toUid)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'swipes');
  }

  // 2. Fetch incoming likes toward me (so mutual matches happen cleanly)
  let likedMeUids = new Set<string>();
  try {
    const incomingLikesSnap = await getDocs(
      query(collection(db, 'swipes'), where('toUid', '==', uid), limit(200)),
    );
    incomingLikesSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.action === 'like' || data.action === 'superlike') {
        likedMeUids.add(String(data.fromUid));
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'swipes');
  }

  // 3. Fetch my blocked UIDs
  let blockedUids = new Set<string>();
  try {
    const blocksSnap = await getDocs(
      query(collection(db, 'users', uid, 'blocks'), limit(100)),
    );
    blockedUids = new Set(blocksSnap.docs.map((d) => d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/blocks`);
  }

  // 4. Query complete & unpaused public profiles
  let profilesSnap;
  try {
    profilesSnap = await getDocs(
      query(
        collection(db, 'profiles'),
        where('isPaused', '==', false),
        where('isComplete', '==', true),
        limit(50),
      ),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'profiles');
  }

  const realProfiles: DiscoveryProfile[] = [];
  profilesSnap.docs.forEach((docSnap) => {
    const p = docSnap.data();
    const targetUid = String(p.uid);
    if (targetUid === uid) return;
    if (swipedToUids.has(targetUid)) return;
    if (blockedUids.has(targetUid)) return;

    const age = Number(p.age) || 18;
    if (age < account.preferences.ageMin || age > account.preferences.ageMax) return;

    const gender = (p.gender as DiscoveryProfile['gender']) || 'femme';
    const seeking = account.preferences.seeking;
    const genderOk =
      seeking.includes('tous') ||
      seeking.length === 0 ||
      (gender === 'femme' && seeking.includes('femmes')) ||
      (gender === 'homme' && seeking.includes('hommes')) ||
      (gender === 'non-binaire' && seeking.includes('non-binaires')) ||
      gender === 'personnalise';
    if (!genderOk) return;

    realProfiles.push({
      id: targetUid,
      source: 'firebase',
      firstName: String(p.firstName || 'Membre'),
      age,
      gender,
      customGenderLabel: p.showGenderOnProfile ? (p.customGender as string | undefined) : undefined,
      city: String(p.city || 'France'),
      distanceKm: 4,
      bio: String(p.bio || ''),
      interests: Array.isArray(p.interests) ? (p.interests as string[]) : [],
      photos:
        Array.isArray(p.photoUrls) && p.photoUrls.length > 0
          ? (p.photoUrls as string[])
          : [DISCOVERY_PROFILES[0].photos[0]],
      profession: p.profession as string | undefined,
      languages: p.languages as string | undefined,
      promptQuestion: p.promptAnswer ? 'Ce qui me fait sourire…' : undefined,
      promptAnswer: p.promptAnswer as string | undefined,
      intent: (p.intent as DiscoveryProfile['intent']) || 'a-definir',
      hasLikedCurrentUser: likedMeUids.has(targetUid),
      sampleGreeting: '',
      sampleFollowUps: [],
    });
  });

  // Prioritize members who already liked you!
  realProfiles.sort((a, b) => Number(b.hasLikedCurrentUser) - Number(a.hasLikedCurrentUser));
  return realProfiles;
}

export function buildMatchId(uid1: string, uid2: string): string {
  return [uid1, uid2].sort().join('__');
}

export async function recordFirebaseSwipe(
  account: UserAccount,
  target: DiscoveryProfile,
  action: SwipeAction,
): Promise<{ matched: boolean; match?: MatchRecord }> {
  const myUid = account.id;
  const swipeId = `${myUid}__${target.id}`;

  try {
    await setDoc(doc(db, 'swipes', swipeId), {
      fromUid: myUid,
      toUid: target.id,
      action,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `swipes/${swipeId}`);
  }

  if (action === 'pass') {
    return { matched: false };
  }

  // Check if partner already liked us
  let partnerLiked = false;
  try {
    const reverseSnap = await getDoc(doc(db, 'swipes', `${target.id}__${myUid}`));
    if (reverseSnap.exists()) {
      const rAction = reverseSnap.data().action;
      if (rAction === 'like' || rAction === 'superlike') {
        partnerLiked = true;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `swipes/${target.id}__${myUid}`);
  }

  if (!partnerLiked) {
    return { matched: false };
  }

  const [userA, userB] = [myUid, target.id].sort();
  const matchId = `${userA}__${userB}`;
  const matchRef = doc(db, 'matches', matchId);

  try {
    const existingMatch = await getDoc(matchRef);
    if (!existingMatch.exists()) {
      await setDoc(matchRef, {
        participantIds: [userA, userB],
        userA,
        userB,
        actionUsed: action === 'superlike' ? 'superlike' : 'like',
        lastMessageText: 'Nouvelle correspondance ! Dites bonjour.',
        lastMessageType: 'text',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${matchId}`);
  }

  return {
    matched: true,
    match: {
      id: matchId,
      profileId: target.id,
      source: 'firebase',
      partnerProfile: target,
      matchedAt: new Date().toISOString(),
      actionUsed: action === 'superlike' ? 'superlike' : 'like',
      unreadCount: 0,
    },
  };
}

export function subscribeFirebaseMatches(
  myUid: string,
  onMatches: (matches: MatchRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'matches'),
    where('participantIds', 'array-contains', myUid),
    limit(40),
  );

  return onSnapshot(
    q,
    async (snap) => {
      try {
        const blocksSnap = await getDocs(
          query(collection(db, 'users', myUid, 'blocks'), limit(100)),
        );
        const blockedSet = new Set(blocksSnap.docs.map((b) => b.id));

        const items = await Promise.all(
          snap.docs.map(async (mDoc) => {
            const data = mDoc.data();
            const participants = (data.participantIds as string[]) || [];
            const partnerUid = participants.find((id) => id !== myUid) || '';
            if (!partnerUid || blockedSet.has(partnerUid)) return null;

            let partnerProfile: DiscoveryProfile | undefined;
            try {
              const pSnap = await getDoc(doc(db, 'profiles', partnerUid));
              if (pSnap.exists()) {
                const p = pSnap.data();
                partnerProfile = {
                  id: partnerUid,
                  source: 'firebase',
                  firstName: String(p.firstName || 'Membre'),
                  age: Number(p.age) || 18,
                  gender: (p.gender as DiscoveryProfile['gender']) || 'femme',
                  city: String(p.city || 'France'),
                  distanceKm: 4,
                  bio: String(p.bio || ''),
                  interests: Array.isArray(p.interests) ? (p.interests as string[]) : [],
                  photos:
                    Array.isArray(p.photoUrls) && p.photoUrls.length > 0
                      ? (p.photoUrls as string[])
                      : [DISCOVERY_PROFILES[0].photos[0]],
                  intent: (p.intent as DiscoveryProfile['intent']) || 'a-definir',
                  hasLikedCurrentUser: true,
                  sampleGreeting: '',
                  sampleFollowUps: [],
                };
              }
            } catch {
              // Ignore missing partner profile
            }

            const record: MatchRecord = {
              id: mDoc.id,
              profileId: partnerUid,
              source: 'firebase',
              partnerProfile,
              matchedAt: toIso(data.createdAt),
              actionUsed: data.actionUsed === 'superlike' ? 'superlike' : 'like',
              unreadCount: 0,
              lastMessageText: (data.lastMessageText as string) || '',
              lastMessageType: (data.lastMessageType as MessageType) || 'text',
              lastMessageAt: toIso(data.lastMessageAt),
            };
            return record;
          }),
        );

        const clean = items.filter((x): x is MatchRecord => x !== null);
        clean.sort((a, b) => (b.lastMessageAt || '').localeCompare(a.lastMessageAt || ''));
        onMatches(clean);
      } catch (e) {
        onError(e instanceof Error ? e : new Error('Erreur correspondances'));
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'matches');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Erreur Firestore'));
      }
    },
  );
}

export function subscribeFirebaseMessages(
  matchId: string,
  myUid: string,
  onMessages: (msgs: ChatMessage[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `matches/${matchId}/messages`;
  const q = query(collection(db, 'matches', matchId, 'messages'), orderBy('createdAt', 'asc'), limit(120));

  return onSnapshot(
    q,
    (snap) => {
      const list: ChatMessage[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          matchId,
          senderId: data.senderId === myUid ? 'me' : String(data.senderId),
          type: (data.type as MessageType) || 'text',
          text: String(data.text || ''),
          mediaDataUrl: data.mediaDataUrl as string | undefined,
          mediaMimeType: data.mediaMimeType as string | undefined,
          mediaDurationSec:
            typeof data.mediaDurationSec === 'number' ? data.mediaDurationSec : undefined,
          location: data.location as MessageLocation | undefined,
          createdAt: toIso(data.createdAt),
          deliveryStatus: 'sent',
        };
      });
      onMessages(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Erreur lecture messages'));
      }
    },
  );
}

export async function sendFirebaseMessage(
  matchId: string,
  myUid: string,
  payload: {
    type: MessageType;
    text: string;
    mediaDataUrl?: string;
    mediaMimeType?: string;
    mediaDurationSec?: number;
    location?: MessageLocation;
  },
): Promise<void> {
  const msgId = `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const msgPath = `matches/${matchId}/messages/${msgId}`;

  const docData: Record<string, unknown> = {
    matchId,
    senderId: myUid,
    type: payload.type,
    text: payload.text.slice(0, 1000),
    createdAt: serverTimestamp(),
  };
  if (payload.mediaDataUrl) docData.mediaDataUrl = payload.mediaDataUrl;
  if (payload.mediaMimeType) docData.mediaMimeType = payload.mediaMimeType;
  if (typeof payload.mediaDurationSec === 'number') {
    docData.mediaDurationSec = payload.mediaDurationSec;
  }
  if (payload.location) docData.location = payload.location;

  try {
    await setDoc(doc(db, 'matches', matchId, 'messages', msgId), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, msgPath);
  }

  const previewText =
    payload.type === 'text'
      ? payload.text.slice(0, 280)
      : payload.type === 'audio'
        ? 'Message vocal'
        : payload.type === 'video'
          ? 'Vidéo partagée'
          : payload.type === 'image'
            ? 'Photo partagée'
            : 'Localisation partagée';

  try {
    await updateDoc(doc(db, 'matches', matchId), {
      lastMessageText: previewText,
      lastMessageType: payload.type,
      lastMessageAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `matches/${matchId}`);
  }
}

export async function blockFirebaseProfile(myUid: string, targetUid: string): Promise<void> {
  try {
    await setDoc(doc(db, 'users', myUid, 'blocks', targetUid), {
      targetUid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${myUid}/blocks/${targetUid}`);
  }
}

export async function unblockFirebaseProfile(myUid: string, targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', myUid, 'blocks', targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${myUid}/blocks/${targetUid}`);
  }
}

export async function fetchFirebaseBlockedIds(myUid: string): Promise<string[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users', myUid, 'blocks'), limit(100)));
    return snap.docs.map((d) => d.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${myUid}/blocks`);
  }
}

export async function submitFirebaseReport(input: {
  reporterUid: string;
  targetUid: string;
  targetName: string;
  reason: string;
  details: string;
}): Promise<void> {
  const repId = `rep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'reports', repId), {
      reporterUid: input.reporterUid,
      targetUid: input.targetUid,
      targetName: input.targetName.slice(0, 60),
      reason: input.reason.slice(0, 120),
      details: input.details.slice(0, 500),
      createdAt: serverTimestamp(),
    });
    await blockFirebaseProfile(input.reporterUid, input.targetUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${repId}`);
  }
}

export async function deleteFirebaseAccountData(myUid: string): Promise<void> {
  try {
    const blocksSnap = await getDocs(query(collection(db, 'users', myUid, 'blocks'), limit(100)));
    await Promise.all(blocksSnap.docs.map((d) => deleteDoc(d.ref)));

    const swipesSnap = await getDocs(
      query(collection(db, 'swipes'), where('fromUid', '==', myUid), limit(200)),
    );
    await Promise.all(swipesSnap.docs.map((d) => deleteDoc(d.ref)));

    await deleteDoc(doc(db, 'profiles', myUid));
    await deleteDoc(doc(db, 'users', myUid));
    await signOut(auth);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${myUid}`);
  }
}

export async function logoutFirebase(): Promise<void> {
  await signOut(auth);
}
