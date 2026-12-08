import { DISCOVERY_PROFILES } from '../data/seedProfiles';
import { compressImageFileToDataUrl } from './mediaHelpers';
import type {
  ChatMessage,
  ContactMethod,
  DiscoveryProfile,
  EncounterPreferences,
  MatchRecord,
  PermissionConsent,
  PrivacySettings,
  ProfilePhoto,
  SafetyReport,
  ServiceStatus,
  SwipeAction,
  UserAccount,
  UserProfile,
} from '../types/app';
import type {
  IAuthService,
  IDiscoveryService,
  IMediaStorageService,
  IMessagingService,
  IProfileService,
  ISafetyService,
  IServiceDiagnostics,
  ServiceResult,
} from './contracts';

const STORAGE_KEYS = {
  accounts: 'entrenous_accounts_v1',
  sessionUserId: 'entrenous_session_user_id_v1',
  pendingCode: 'entrenous_pending_code_v1',
  swipesPrefix: 'entrenous_swipes_v1_',
  matchesPrefix: 'entrenous_matches_v1_',
  messagesPrefix: 'entrenous_messages_v1_',
  blockedPrefix: 'entrenous_blocked_v1_',
  reportsPrefix: 'entrenous_reports_v1_',
  simulateNetworkError: 'entrenous_simulate_network_error_v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

function simpleHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return `local_${Math.abs(hash).toString(36)}`;
}

export function calculateAgeFromBirthdate(birthdateIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdateIso)) return null;
  const [y, m, d] = birthdateIso.split('-').map(Number);
  const birth = new Date(y, m - 1, d);
  if (
    birth.getFullYear() !== y ||
    birth.getMonth() !== m - 1 ||
    birth.getDate() !== d
  ) {
    return null;
  }
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  if (age < 0 || age > 120) return null;
  return age;
}

function generateSixDigitCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function simulateDelay(ms = 220): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function checkSimulatedFailure<T>(): ServiceResult<T> | null {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Connexion internet interrompue. Vérifiez votre réseau puis réessayez.',
      errorCode: 'NETWORK_ERROR',
    };
  }
  const simError = window.localStorage.getItem(STORAGE_KEYS.simulateNetworkError) === 'true';
  if (simError) {
    return {
      ok: false,
      error:
        'Impossible de joindre le service (erreur de connexion simulée). Désactivez la simulation dans Réglages ou réessayez.',
      errorCode: 'NETWORK_ERROR',
    };
  }
  return null;
}

function getAllAccounts(): UserAccount[] {
  return readJson<UserAccount[]>(STORAGE_KEYS.accounts, []);
}

function saveAllAccounts(accounts: UserAccount[]): void {
  writeJson(STORAGE_KEYS.accounts, accounts);
}

function getCurrentAccountSync(): UserAccount | null {
  const userId = window.localStorage.getItem(STORAGE_KEYS.sessionUserId);
  if (!userId) return null;
  const accounts = getAllAccounts();
  return accounts.find((a) => a.id === userId) ?? null;
}

function saveAccountSync(updated: UserAccount): void {
  const accounts = getAllAccounts();
  const idx = accounts.findIndex((a) => a.id === updated.id);
  if (idx >= 0) {
    accounts[idx] = updated;
  } else {
    accounts.push(updated);
  }
  saveAllAccounts(accounts);
}

export const localAuthService: IAuthService = {
  async getCurrentSession() {
    await simulateDelay(140);
    const failure = checkSimulatedFailure<UserAccount | null>();
    if (failure) return failure;
    return { ok: true, data: getCurrentAccountSync() };
  },

  async registerAccount(input: {
    contactMethod: ContactMethod;
    contactValue: string;
    password: string;
  }) {
    await simulateDelay(260);
    const failure = checkSimulatedFailure<{ account: UserAccount; demoVerificationCode: string }>();
    if (failure) return failure;

    const normalized = input.contactValue.trim().toLowerCase();
    const accounts = getAllAccounts();
    if (accounts.some((a) => a.contactValue.toLowerCase() === normalized)) {
      return {
        ok: false,
        error: 'Un compte existe déjà avec cet identifiant. Essayez plutôt de vous connecter.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const demoCode = generateSixDigitCode();
    const newAccount: UserAccount = {
      id: `user_${Date.now().toString(36)}`,
      contactMethod: input.contactMethod,
      contactValue: input.contactValue.trim(),
      passwordHash: simpleHash(input.password),
      isVerified: false,
      createdAt: new Date().toISOString(),
      onboardingCompleted: false,
      profile: {
        firstName: '',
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
        maxDistanceKm: 30,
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

    saveAccountSync(newAccount);
    window.localStorage.setItem(STORAGE_KEYS.sessionUserId, newAccount.id);
    window.localStorage.setItem(STORAGE_KEYS.pendingCode, demoCode);

    return { ok: true, data: { account: newAccount, demoVerificationCode: demoCode } };
  },

  async loginWithCredentials(input: { contactValue: string; password: string }) {
    await simulateDelay(260);
    const failure = checkSimulatedFailure<UserAccount>();
    if (failure) return failure;

    const normalized = input.contactValue.trim().toLowerCase();
    const accounts = getAllAccounts();
    const account = accounts.find((a) => a.contactValue.toLowerCase() === normalized);
    if (!account) {
      return {
        ok: false,
        error: 'Aucun compte local trouvé avec cet e-mail ou ce numéro.',
        errorCode: 'AUTH_ERROR',
      };
    }
    if (account.passwordHash !== simpleHash(input.password)) {
      return {
        ok: false,
        error: 'Mot de passe incorrect. Vérifiez votre saisie.',
        errorCode: 'AUTH_ERROR',
      };
    }
    window.localStorage.setItem(STORAGE_KEYS.sessionUserId, account.id);
    return { ok: true, data: account };
  },

  async requestVerificationCode() {
    await simulateDelay(220);
    const failure = checkSimulatedFailure<{ demoCode: string }>();
    if (failure) return failure;
    const code = generateSixDigitCode();
    window.localStorage.setItem(STORAGE_KEYS.pendingCode, code);
    return { ok: true, data: { demoCode: code } };
  },

  async verifyCode(code: string) {
    await simulateDelay(200);
    const failure = checkSimulatedFailure<UserAccount>();
    if (failure) return failure;
    const expected = window.localStorage.getItem(STORAGE_KEYS.pendingCode);
    const current = getCurrentAccountSync();
    if (!current) {
      return { ok: false, error: 'Session expirée.', errorCode: 'AUTH_ERROR' };
    }
    if (!expected || code.trim() !== expected) {
      return {
        ok: false,
        error: 'Le code saisi ne correspond pas au code de vérification affiché.',
        errorCode: 'VALIDATION_ERROR',
      };
    }
    const updated: UserAccount = { ...current, isVerified: true };
    saveAccountSync(updated);
    return { ok: true, data: updated };
  },

  async logout() {
    await simulateDelay(120);
    window.localStorage.removeItem(STORAGE_KEYS.sessionUserId);
    return { ok: true };
  },

  async deleteAccount() {
    await simulateDelay(260);
    const current = getCurrentAccountSync();
    if (current) {
      const remaining = getAllAccounts().filter((a) => a.id !== current.id);
      saveAllAccounts(remaining);
      window.localStorage.removeItem(`${STORAGE_KEYS.swipesPrefix}${current.id}`);
      window.localStorage.removeItem(`${STORAGE_KEYS.matchesPrefix}${current.id}`);
      window.localStorage.removeItem(`${STORAGE_KEYS.messagesPrefix}${current.id}`);
      window.localStorage.removeItem(`${STORAGE_KEYS.blockedPrefix}${current.id}`);
      window.localStorage.removeItem(`${STORAGE_KEYS.reportsPrefix}${current.id}`);
    }
    window.localStorage.removeItem(STORAGE_KEYS.sessionUserId);
    window.localStorage.removeItem(STORAGE_KEYS.pendingCode);
    return { ok: true };
  },
};

export const localProfileService: IProfileService = {
  async updateBirthdate(birthdate: string) {
    await simulateDelay(180);
    const failure = checkSimulatedFailure<UserAccount>();
    if (failure) return failure;

    const age = calculateAgeFromBirthdate(birthdate);
    if (age === null) {
      return {
        ok: false,
        error: 'Veuillez saisir une date de naissance valide.',
        errorCode: 'VALIDATION_ERROR',
      };
    }
    if (age < 18) {
      return {
        ok: false,
        error: 'Entre Nous est strictement réservé aux adultes âgés de 18 ans ou plus.',
        errorCode: 'VALIDATION_ERROR',
      };
    }
    const current = getCurrentAccountSync();
    if (!current) {
      return { ok: false, error: 'Session introuvable.', errorCode: 'AUTH_ERROR' };
    }
    const updated: UserAccount = {
      ...current,
      profile: { ...current.profile, birthdate, age },
    };
    saveAccountSync(updated);
    return { ok: true, data: updated };
  },

  async updateGender(gender, customGender, showOnProfile) {
    await simulateDelay(160);
    const failure = checkSimulatedFailure<UserAccount>();
    if (failure) return failure;
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session introuvable.', errorCode: 'AUTH_ERROR' };

    const updated: UserAccount = {
      ...current,
      profile: {
        ...current.profile,
        gender,
        customGender: gender === 'personnalise' ? customGender?.trim() : undefined,
      },
      privacy: {
        ...current.privacy,
        showGenderOnProfile: showOnProfile,
      },
    };
    saveAccountSync(updated);
    return { ok: true, data: updated };
  },

  async updatePreferences(preferences: EncounterPreferences) {
    await simulateDelay(160);
    const failure = checkSimulatedFailure<UserAccount>();
    if (failure) return failure;
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session introuvable.', errorCode: 'AUTH_ERROR' };

    const updated: UserAccount = { ...current, preferences };
    saveAccountSync(updated);
    return { ok: true, data: updated };
  },

  async updateProfile(profilePatch: Partial<UserProfile>, markCompleted?: boolean) {
    await simulateDelay(200);
    const failure = checkSimulatedFailure<UserAccount>();
    if (failure) return failure;
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session introuvable.', errorCode: 'AUTH_ERROR' };

    const updated: UserAccount = {
      ...current,
      onboardingCompleted:
        markCompleted !== undefined ? markCompleted : current.onboardingCompleted,
      profile: {
        ...current.profile,
        ...profilePatch,
      },
    };
    saveAccountSync(updated);
    return { ok: true, data: updated };
  },

  async updatePermissions(permissionsPatch: Partial<PermissionConsent>) {
    await simulateDelay(150);
    const failure = checkSimulatedFailure<UserAccount>();
    if (failure) return failure;
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session introuvable.', errorCode: 'AUTH_ERROR' };

    const updated: UserAccount = {
      ...current,
      onboardingCompleted: true,
      permissions: {
        ...current.permissions,
        ...permissionsPatch,
      },
    };
    saveAccountSync(updated);
    return { ok: true, data: updated };
  },

  async updatePrivacy(privacyPatch: Partial<PrivacySettings>) {
    await simulateDelay(160);
    const failure = checkSimulatedFailure<UserAccount>();
    if (failure) return failure;
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session introuvable.', errorCode: 'AUTH_ERROR' };

    const updated: UserAccount = {
      ...current,
      privacy: {
        ...current.privacy,
        ...privacyPatch,
      },
    };
    saveAccountSync(updated);
    return { ok: true, data: updated };
  },

  isProfileComplete(account: UserAccount) {
    const missing: string[] = [];
    if (!account.profile.firstName.trim()) missing.push('Prénom ou pseudonyme');
    if (!account.profile.city.trim()) missing.push('Ville');
    if (account.profile.bio.trim().length < 20) missing.push('Biographie (20 car. min.)');
    if (account.profile.interests.length < 3) missing.push('Au moins 3 centres d’intérêt');
    const visiblePhotos = account.profile.photos.filter((p) => p.isVisible);
    if (visiblePhotos.length < 1) missing.push('Au moins 1 photo visible');
    return { complete: missing.length === 0, missingFields: missing };
  },
};

export const localMediaStorageService: IMediaStorageService = {
  async processPhotoFile(file: File): Promise<ServiceResult<ProfilePhoto>> {
    const res = await compressImageFileToDataUrl(file, 640, 0.76, 190000);
    if (!res.ok) {
      return {
        ok: false,
        error: res.error,
        errorCode: 'VALIDATION_ERROR',
      };
    }
    return {
      ok: true,
      data: {
        id: `photo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        url: res.dataUrl,
        isPrimary: false,
        isVisible: true,
        source: 'upload',
      },
    };
  },
};

function matchesPreferences(profile: DiscoveryProfile, account: UserAccount): boolean {
  const { seeking, ageMin, ageMax, maxDistanceKm } = account.preferences;
  if (profile.age < ageMin || profile.age > ageMax) return false;
  if (profile.distanceKm > maxDistanceKm) return false;

  if (seeking.includes('tous') || seeking.length === 0) return true;
  if (profile.gender === 'femme' && seeking.includes('femmes')) return true;
  if (profile.gender === 'homme' && seeking.includes('hommes')) return true;
  if (profile.gender === 'non-binaire' && seeking.includes('non-binaires')) return true;
  if (profile.gender === 'personnalise') return true;
  return false;
}

export const localDiscoveryService: IDiscoveryService = {
  async getCompatibleProfiles(account: UserAccount) {
    await simulateDelay(240);
    const failure = checkSimulatedFailure<DiscoveryProfile[]>();
    if (failure) return failure;

    const swiped = readJson<Record<string, SwipeAction>>(
      `${STORAGE_KEYS.swipesPrefix}${account.id}`,
      {},
    );
    const blocked = readJson<string[]>(`${STORAGE_KEYS.blockedPrefix}${account.id}`, []);

    const filtered = DISCOVERY_PROFILES.filter((p) => {
      if (swiped[p.id]) return false;
      if (blocked.includes(p.id)) return false;
      return matchesPreferences(p, account);
    });

    return { ok: true, data: filtered };
  },

  async recordSwipe(account, targetProfile, action) {
    await simulateDelay(180);
    const failure = checkSimulatedFailure<{ matched: boolean; match?: MatchRecord }>();
    if (failure) return failure;

    const swipeKey = `${STORAGE_KEYS.swipesPrefix}${account.id}`;
    const swipes = readJson<Record<string, SwipeAction>>(swipeKey, {});
    swipes[targetProfile.id] = action;
    writeJson(swipeKey, swipes);

    const isPositive = action === 'like' || action === 'superlike';
    const isMutual = isPositive && (targetProfile.hasLikedCurrentUser || action === 'superlike');

    if (isMutual) {
      const matchesKey = `${STORAGE_KEYS.matchesPrefix}${account.id}`;
      const existing = readJson<MatchRecord[]>(matchesKey, []);
      if (!existing.some((m) => m.profileId === targetProfile.id)) {
        const match: MatchRecord = {
          id: `match_${targetProfile.id}`,
          profileId: targetProfile.id,
          matchedAt: new Date().toISOString(),
          actionUsed: action === 'superlike' ? 'superlike' : 'like',
          unreadCount: 1,
          lastMessageAt: new Date().toISOString(),
        };
        writeJson(matchesKey, [match, ...existing]);

        const msgKey = `${STORAGE_KEYS.messagesPrefix}${account.id}`;
        const allMessages = readJson<Record<string, ChatMessage[]>>(msgKey, {});
        allMessages[match.id] = [
          {
            id: `msg_init_${Date.now().toString(36)}`,
            matchId: match.id,
            senderId: targetProfile.id,
            type: 'text',
            text: targetProfile.sampleGreeting,
            createdAt: new Date().toISOString(),
            deliveryStatus: 'local-only',
            isSimulatedReply: true,
          },
        ];
        writeJson(msgKey, allMessages);

        return { ok: true, data: { matched: true, match } };
      }
    }

    return { ok: true, data: { matched: false } };
  },

  async resetDemoDiscovery() {
    await simulateDelay(160);
    const current = getCurrentAccountSync();
    if (current) {
      window.localStorage.removeItem(`${STORAGE_KEYS.swipesPrefix}${current.id}`);
    }
    return { ok: true };
  },
};

export const localMessagingService: IMessagingService = {
  async getMatches() {
    await simulateDelay(180);
    const failure = checkSimulatedFailure<MatchRecord[]>();
    if (failure) return failure;
    const current = getCurrentAccountSync();
    if (!current) return { ok: true, data: [] };

    const matches = readJson<MatchRecord[]>(`${STORAGE_KEYS.matchesPrefix}${current.id}`, []);
    const blocked = readJson<string[]>(`${STORAGE_KEYS.blockedPrefix}${current.id}`, []);
    return {
      ok: true,
      data: matches.filter((m) => !blocked.includes(m.profileId)),
    };
  },

  async getMessages(matchId: string) {
    await simulateDelay(140);
    const failure = checkSimulatedFailure<ChatMessage[]>();
    if (failure) return failure;
    const current = getCurrentAccountSync();
    if (!current) return { ok: true, data: [] };

    const allMessages = readJson<Record<string, ChatMessage[]>>(
      `${STORAGE_KEYS.messagesPrefix}${current.id}`,
      {},
    );
    return { ok: true, data: allMessages[matchId] ?? [] };
  },

  async sendMessage(matchId: string, payloadOrText) {
    await simulateDelay(160);
    const failure = checkSimulatedFailure<ChatMessage>();
    if (failure) return failure;
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session expirée.', errorCode: 'AUTH_ERROR' };

    const payload =
      typeof payloadOrText === 'string'
        ? { type: 'text' as const, text: payloadOrText }
        : payloadOrText;

    const trimmed = payload.text.trim();
    if (payload.type === 'text' && !trimmed) {
      return {
        ok: false,
        error: 'Écrivez un message avant d’envoyer.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const msgKey = `${STORAGE_KEYS.messagesPrefix}${current.id}`;
    const allMessages = readJson<Record<string, ChatMessage[]>>(msgKey, {});
    const newMsg: ChatMessage = {
      id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      matchId,
      senderId: 'me',
      type: payload.type,
      text: trimmed,
      mediaDataUrl: payload.mediaDataUrl,
      mediaMimeType: payload.mediaMimeType,
      mediaDurationSec: payload.mediaDurationSec,
      location: payload.location,
      createdAt: new Date().toISOString(),
      deliveryStatus: 'local-only',
    };
    allMessages[matchId] = [...(allMessages[matchId] ?? []), newMsg];
    writeJson(msgKey, allMessages);

    const matchesKey = `${STORAGE_KEYS.matchesPrefix}${current.id}`;
    const matches = readJson<MatchRecord[]>(matchesKey, []);
    writeJson(
      matchesKey,
      matches.map((m) => (m.id === matchId ? { ...m, lastMessageAt: newMsg.createdAt } : m)),
    );

    return { ok: true, data: newMsg };
  },

  async requestDemoReply(matchId: string, profile: DiscoveryProfile) {
    await simulateDelay(450);
    const failure = checkSimulatedFailure<ChatMessage>();
    if (failure) return failure;
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session expirée.', errorCode: 'AUTH_ERROR' };

    const msgKey = `${STORAGE_KEYS.messagesPrefix}${current.id}`;
    const allMessages = readJson<Record<string, ChatMessage[]>>(msgKey, {});
    const thread = allMessages[matchId] ?? [];
    const simCount = thread.filter((m) => m.senderId !== 'me').length;
    const replyText =
      profile.sampleFollowUps[simCount % profile.sampleFollowUps.length] ??
      'Merci pour ton message ! (Réponse locale de démonstration)';

    const reply: ChatMessage = {
      id: `msg_sim_${Date.now().toString(36)}`,
      matchId,
      senderId: profile.id,
      type: 'text',
      text: replyText,
      createdAt: new Date().toISOString(),
      deliveryStatus: 'local-only',
      isSimulatedReply: true,
    };
    allMessages[matchId] = [...thread, reply];
    writeJson(msgKey, allMessages);

    return { ok: true, data: reply };
  },

  async markMatchRead(matchId: string) {
    const current = getCurrentAccountSync();
    if (!current) return { ok: true };
    const matchesKey = `${STORAGE_KEYS.matchesPrefix}${current.id}`;
    const matches = readJson<MatchRecord[]>(matchesKey, []);
    writeJson(
      matchesKey,
      matches.map((m) => (m.id === matchId ? { ...m, unreadCount: 0 } : m)),
    );
    return { ok: true };
  },
};

export const localSafetyService: ISafetyService = {
  getBlockedIds() {
    const current = getCurrentAccountSync();
    if (!current) return [];
    return readJson<string[]>(`${STORAGE_KEYS.blockedPrefix}${current.id}`, []);
  },

  getReports() {
    const current = getCurrentAccountSync();
    if (!current) return [];
    return readJson<SafetyReport[]>(`${STORAGE_KEYS.reportsPrefix}${current.id}`, []);
  },

  async blockProfile(profileId: string) {
    await simulateDelay(160);
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session introuvable.', errorCode: 'AUTH_ERROR' };
    const key = `${STORAGE_KEYS.blockedPrefix}${current.id}`;
    const blocked = readJson<string[]>(key, []);
    if (!blocked.includes(profileId)) {
      writeJson(key, [...blocked, profileId]);
    }
    return { ok: true };
  },

  async unblockProfile(profileId: string) {
    await simulateDelay(140);
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session introuvable.', errorCode: 'AUTH_ERROR' };
    const key = `${STORAGE_KEYS.blockedPrefix}${current.id}`;
    const blocked = readJson<string[]>(key, []);
    writeJson(
      key,
      blocked.filter((id) => id !== profileId),
    );
    return { ok: true };
  },

  async reportProfile(input) {
    await simulateDelay(200);
    const current = getCurrentAccountSync();
    if (!current) return { ok: false, error: 'Session introuvable.', errorCode: 'AUTH_ERROR' };
    const report: SafetyReport = {
      id: `rep_${Date.now().toString(36)}`,
      targetProfileId: input.targetProfileId,
      targetName: input.targetName,
      reason: input.reason,
      details: input.details.trim(),
      createdAt: new Date().toISOString(),
    };
    const repKey = `${STORAGE_KEYS.reportsPrefix}${current.id}`;
    const reports = readJson<SafetyReport[]>(repKey, []);
    writeJson(repKey, [report, ...reports]);
    await this.blockProfile(input.targetProfileId);
    return { ok: true, data: report };
  },
};

export const serviceDiagnostics: IServiceDiagnostics = {
  getCapabilities(): ServiceStatus[] {
    return [
      {
        key: 'auth',
        label: 'Authentification & vérification',
        mode: 'local',
        summary:
          'Actif en mode local (validation 18+, mot de passe et code de test affiché à l’écran). Aucun SMS ni e-mail réel envoyé.',
        targetIntegration: 'Firebase Auth / Supabase Auth / passerelle SMS',
      },
      {
        key: 'database',
        label: 'Profils, préférences & correspondances',
        mode: 'local',
        summary:
          'Sauvegardé localement dans votre navigateur avec profils d’exemple intégrés. Aucun serveur distant connecté.',
        targetIntegration: 'Cloud Firestore / PostgreSQL',
      },
      {
        key: 'storage',
        label: 'Photos de profil',
        mode: 'local',
        summary:
          'Import depuis l’appareil et redimensionnement local actif. Contrôle de visibilité et photo principale prêts.',
        targetIntegration: 'Cloud Storage / S3 + modération automatique',
      },
      {
        key: 'messaging',
        label: 'Messagerie en temps réel',
        mode: 'local',
        summary:
          'Envoi local et réponses de démonstration explicites. Aucune distribution vers de vrais utilisateurs distants.',
        targetIntegration: 'WebSockets / Firestore listeners',
      },
      {
        key: 'notifications',
        label: 'Localisation & notifications',
        mode: 'browser',
        summary:
          'Utilise les permissions natives du navigateur uniquement après consentement explicite.',
        targetIntegration: 'Push API / Service Worker',
      },
    ];
  },

  isNetworkSimulationEnabled() {
    return window.localStorage.getItem(STORAGE_KEYS.simulateNetworkError) === 'true';
  },

  setNetworkSimulationEnabled(enabled: boolean) {
    window.localStorage.setItem(STORAGE_KEYS.simulateNetworkError, enabled ? 'true' : 'false');
  },
};
