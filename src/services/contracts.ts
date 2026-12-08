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

export interface ServiceResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  errorCode?: 'NETWORK_ERROR' | 'VALIDATION_ERROR' | 'AUTH_ERROR' | 'NOT_FOUND';
}

export interface IAuthService {
  getCurrentSession(): Promise<ServiceResult<UserAccount | null>>;
  registerAccount(input: {
    contactMethod: ContactMethod;
    contactValue: string;
    password: string;
  }): Promise<ServiceResult<{ account: UserAccount; demoVerificationCode: string }>>;
  loginWithCredentials(input: {
    contactValue: string;
    password: string;
  }): Promise<ServiceResult<UserAccount>>;
  requestVerificationCode(): Promise<ServiceResult<{ demoCode: string }>>;
  verifyCode(code: string): Promise<ServiceResult<UserAccount>>;
  logout(): Promise<ServiceResult<void>>;
  deleteAccount(): Promise<ServiceResult<void>>;
}

export interface IProfileService {
  updateBirthdate(birthdate: string): Promise<ServiceResult<UserAccount>>;
  updateGender(
    gender: UserProfile['gender'],
    customGender: string | undefined,
    showOnProfile: boolean,
  ): Promise<ServiceResult<UserAccount>>;
  updatePreferences(preferences: EncounterPreferences): Promise<ServiceResult<UserAccount>>;
  updateProfile(profile: Partial<UserProfile>, markCompleted?: boolean): Promise<ServiceResult<UserAccount>>;
  updatePermissions(permissions: Partial<PermissionConsent>): Promise<ServiceResult<UserAccount>>;
  updatePrivacy(privacy: Partial<PrivacySettings>): Promise<ServiceResult<UserAccount>>;
  isProfileComplete(account: UserAccount): { complete: boolean; missingFields: string[] };
}

export interface IMediaStorageService {
  processPhotoFile(file: File): Promise<ServiceResult<ProfilePhoto>>;
}

export interface IDiscoveryService {
  getCompatibleProfiles(account: UserAccount): Promise<ServiceResult<DiscoveryProfile[]>>;
  recordSwipe(
    account: UserAccount,
    targetProfile: DiscoveryProfile,
    action: SwipeAction,
  ): Promise<ServiceResult<{ matched: boolean; match?: MatchRecord }>>;
  resetDemoDiscovery(): Promise<ServiceResult<void>>;
}

export interface RichMessagePayload {
  type: ChatMessage['type'];
  text: string;
  mediaDataUrl?: string;
  mediaMimeType?: string;
  mediaDurationSec?: number;
  location?: ChatMessage['location'];
}

export interface IMessagingService {
  getMatches(): Promise<ServiceResult<MatchRecord[]>>;
  getMessages(matchId: string): Promise<ServiceResult<ChatMessage[]>>;
  sendMessage(matchId: string, payload: string | RichMessagePayload): Promise<ServiceResult<ChatMessage>>;
  requestDemoReply(matchId: string, profile: DiscoveryProfile): Promise<ServiceResult<ChatMessage>>;
  markMatchRead(matchId: string): Promise<ServiceResult<void>>;
}

export interface ISafetyService {
  getBlockedIds(): string[];
  getReports(): SafetyReport[];
  blockProfile(profileId: string): Promise<ServiceResult<void>>;
  unblockProfile(profileId: string): Promise<ServiceResult<void>>;
  reportProfile(input: {
    targetProfileId: string;
    targetName: string;
    reason: string;
    details: string;
  }): Promise<ServiceResult<SafetyReport>>;
}

export interface IServiceDiagnostics {
  getCapabilities(): ServiceStatus[];
  isNetworkSimulationEnabled(): boolean;
  setNetworkSimulationEnabled(enabled: boolean): void;
}
