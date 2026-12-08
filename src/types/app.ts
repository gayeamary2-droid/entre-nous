export type ContactMethod = 'email' | 'phone' | 'google';

export type GenderIdentity = 'femme' | 'homme' | 'non-binaire' | 'personnalise';

export type SeekingPreference = 'femmes' | 'hommes' | 'non-binaires' | 'tous';

export type RelationshipIntent =
  | 'serieuse'
  | 'decouvrir'
  | 'spontane'
  | 'a-definir';

export type OnboardingStep =
  | 'welcome'
  | 'login'
  | 'account'
  | 'verification'
  | 'birthdate'
  | 'gender'
  | 'preferences'
  | 'profile'
  | 'permissions';

export type MainTab = 'discover' | 'matches' | 'profile' | 'settings';

export type MessageType = 'text' | 'audio' | 'video' | 'image' | 'location';

export interface MessageLocation {
  lat: number;
  lng: number;
  label: string;
}

export interface ProfilePhoto {
  id: string;
  url: string;
  isPrimary: boolean;
  isVisible: boolean;
  source: 'upload' | 'preset';
  caption?: string;
}

export interface EncounterPreferences {
  seeking: SeekingPreference[];
  ageMin: number;
  ageMax: number;
  maxDistanceKm: number;
  intent: RelationshipIntent;
}

export interface PermissionConsent {
  locationGranted: boolean;
  locationSkipped: boolean;
  locationLabel?: string;
  notificationsGranted: boolean;
  notificationsSkipped: boolean;
}

export interface PrivacySettings {
  showGenderOnProfile: boolean;
  showApproximateDistance: boolean;
  pauseDiscovery: boolean;
  hideFromSearchByCity: boolean;
}

export interface UserProfile {
  firstName: string;
  birthdate: string;
  age: number;
  gender: GenderIdentity;
  customGender?: string;
  city: string;
  bio: string;
  interests: string[];
  photos: ProfilePhoto[];
  profession?: string;
  languages?: string;
  promptAnswer?: string;
}

export interface UserAccount {
  id: string;
  authProvider?: 'firebase' | 'local';
  contactMethod: ContactMethod;
  contactValue: string;
  passwordHash: string;
  isVerified: boolean;
  createdAt: string;
  onboardingCompleted: boolean;
  profile: UserProfile;
  preferences: EncounterPreferences;
  permissions: PermissionConsent;
  privacy: PrivacySettings;
}

export interface DiscoveryProfile {
  id: string;
  source?: 'firebase' | 'demo';
  firstName: string;
  age: number;
  gender: GenderIdentity;
  customGenderLabel?: string;
  city: string;
  distanceKm: number;
  bio: string;
  interests: string[];
  photos: string[];
  profession?: string;
  languages?: string;
  promptQuestion?: string;
  promptAnswer?: string;
  intent: RelationshipIntent;
  hasLikedCurrentUser: boolean;
  sampleGreeting: string;
  sampleFollowUps: string[];
}

export type SwipeAction = 'like' | 'pass' | 'superlike';

export interface ChatMessage {
  id: string;
  matchId: string;
  senderId: 'me' | string;
  type: MessageType;
  text: string;
  mediaDataUrl?: string;
  mediaMimeType?: string;
  mediaDurationSec?: number;
  location?: MessageLocation;
  createdAt: string;
  deliveryStatus: 'sent' | 'local-only';
  isSimulatedReply?: boolean;
}

export interface MatchRecord {
  id: string;
  profileId: string;
  source?: 'firebase' | 'demo';
  partnerProfile?: DiscoveryProfile;
  matchedAt: string;
  actionUsed: 'like' | 'superlike';
  unreadCount: number;
  lastMessageText?: string;
  lastMessageType?: MessageType;
  lastMessageAt?: string;
}

export interface SafetyReport {
  id: string;
  targetProfileId: string;
  targetName: string;
  reason: string;
  details: string;
  createdAt: string;
}

export interface ServiceStatus {
  key: 'auth' | 'database' | 'storage' | 'messaging' | 'notifications';
  label: string;
  mode: 'firebase' | 'local' | 'browser' | 'unconnected';
  summary: string;
  targetIntegration: string;
}
