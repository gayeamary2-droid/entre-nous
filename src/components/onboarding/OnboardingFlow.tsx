import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Camera,
  Check,
  Eye,
  EyeOff,
  HeartHandshake,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import { INTEREST_OPTIONS, PRESET_AVATAR_OPTIONS } from '../../data/seedProfiles';
import {
  calculateAgeFromBirthdate,
  localAuthService,
  localMediaStorageService,
  localProfileService,
} from '../../services/localAdapter';
import {
  signInWithGoogleFirebase,
  syncFirebasePrivateUser,
  syncFirebasePublicProfile,
} from '../../services/firebaseAdapter';
import type {
  ContactMethod,
  EncounterPreferences,
  GenderIdentity,
  OnboardingStep,
  ProfilePhoto,
  RelationshipIntent,
  SeekingPreference,
  UserAccount,
} from '../../types/app';
import { BrandLogo, ErrorAlert, HonestyNotice, SafeImage } from '../common/BrandLogo';
import { Gender3DScene, GenderOptionEmblem } from '../three/Gender3DScene';
import { Welcome3DScene } from '../three/Welcome3DScene';
import { TermsModal } from './TermsModal';

interface OnboardingFlowProps {
  initialStep: OnboardingStep;
  account: UserAccount | null;
  onAccountChange: (account: UserAccount | null) => void;
  onFinishOnboarding: (account: UserAccount) => void;
}

const PROGRESS_STEPS: OnboardingStep[] = [
  'account',
  'verification',
  'birthdate',
  'gender',
  'preferences',
  'profile',
  'permissions',
];

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  initialStep,
  account,
  onAccountChange,
  onFinishOnboarding,
}) => {
  const [step, setStep] = useState<OnboardingStep>(initialStep);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [termsOpen, setTermsOpen] = useState(false);

  // Account creation / Login
  const [contactMethod, setContactMethod] = useState<ContactMethod>('email');
  const [contactValue, setContactValue] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);

  // Verification
  const [demoCode, setDemoCode] = useState<string>('');
  const [codeInput, setCodeInput] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Birthdate
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');

  // Gender
  const [gender, setGender] = useState<GenderIdentity>(account?.profile.gender ?? 'femme');
  const [customGender, setCustomGender] = useState(account?.profile.customGender ?? '');
  const [showGenderOnProfile, setShowGenderOnProfile] = useState(
    account?.privacy.showGenderOnProfile ?? true,
  );

  // Preferences
  const [seeking, setSeeking] = useState<SeekingPreference[]>(
    account?.preferences.seeking ?? ['tous'],
  );
  const [ageMin, setAgeMin] = useState(account?.preferences.ageMin ?? 22);
  const [ageMax, setAgeMax] = useState(account?.preferences.ageMax ?? 42);
  const [maxDistanceKm, setMaxDistanceKm] = useState(
    account?.preferences.maxDistanceKm ?? 30,
  );
  const [intent, setIntent] = useState<RelationshipIntent>(
    account?.preferences.intent ?? 'serieuse',
  );

  // Profile
  const [firstName, setFirstName] = useState(account?.profile.firstName ?? '');
  const [city, setCity] = useState(account?.profile.city ?? '');
  const [bio, setBio] = useState(account?.profile.bio ?? '');
  const [interests, setInterests] = useState<string[]>(account?.profile.interests ?? []);
  const [customInterest, setCustomInterest] = useState('');
  const [photos, setPhotos] = useState<ProfilePhoto[]>(account?.profile.photos ?? []);
  const [profession, setProfession] = useState(account?.profile.profession ?? '');
  const [languages, setLanguages] = useState(account?.profile.languages ?? '');
  const [promptAnswer, setPromptAnswer] = useState(account?.profile.promptAnswer ?? '');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Permissions feedback
  const [locationStatusMsg, setLocationStatusMsg] = useState<string | null>(null);
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const stepIndex = PROGRESS_STEPS.indexOf(step);
  const progressPct =
    stepIndex >= 0 ? Math.round(((stepIndex + 1) / PROGRESS_STEPS.length) * 100) : 0;

  const goBack = () => {
    setError(null);
    if (step === 'login' || step === 'account') {
      setStep('welcome');
      return;
    }
    if (stepIndex > 0) {
      setStep(PROGRESS_STEPS[stepIndex - 1]);
    } else {
      setStep('welcome');
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    const res = await signInWithGoogleFirebase();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const fbAcc = res.account;
    onAccountChange(fbAcc);
    if (fbAcc.profile.firstName) setFirstName(fbAcc.profile.firstName);
    if (fbAcc.profile.city) setCity(fbAcc.profile.city);
    if (fbAcc.profile.bio) setBio(fbAcc.profile.bio);
    if (fbAcc.profile.interests.length) setInterests(fbAcc.profile.interests);
    if (fbAcc.profile.photos.length) setPhotos(fbAcc.profile.photos);

    if (fbAcc.onboardingCompleted) {
      onFinishOnboarding(fbAcc);
    } else if (!fbAcc.profile.birthdate || fbAcc.profile.age < 18) {
      setStep('birthdate');
    } else if (!fbAcc.profile.city || !fbAcc.profile.bio) {
      setStep('profile');
    } else {
      setStep('permissions');
    }
  };

  // Handlers
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = contactValue.trim();
    if (contactMethod === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        setError('Veuillez saisir une adresse e-mail valide (ex. claire@exemple.fr).');
        return;
      }
    } else {
      const digits = trimmed.replace(/[\s.-]/g, '');
      if (!/^\+?\d{9,15}$/.test(digits)) {
        setError('Veuillez saisir un numéro de téléphone valide (9 à 15 chiffres).');
        return;
      }
    }

    if (password.length < 8) {
      setError('Votre mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    if (!acceptTerms) {
      setError('Vous devez accepter les conditions d’utilisation pour créer votre compte.');
      return;
    }

    setBusy(true);
    const res = await localAuthService.registerAccount({
      contactMethod,
      contactValue: trimmed,
      password,
    });
    setBusy(false);

    if (!res.ok || !res.data) {
      setError(res.error ?? 'Impossible de créer le compte.');
      return;
    }

    onAccountChange(res.data.account);
    setDemoCode(res.data.demoVerificationCode);
    setCodeInput('');
    setResendCooldown(20);
    setStep('verification');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!contactValue.trim() || !password) {
      setError('Veuillez renseigner votre identifiant et votre mot de passe.');
      return;
    }
    setBusy(true);
    const res = await localAuthService.loginWithCredentials({
      contactValue,
      password,
    });
    setBusy(false);

    if (!res.ok || !res.data) {
      setError(res.error ?? 'Connexion impossible.');
      return;
    }
    onAccountChange(res.data);
    if (res.data.onboardingCompleted) {
      onFinishOnboarding(res.data);
    } else if (!res.data.isVerified) {
      const codeRes = await localAuthService.requestVerificationCode();
      if (codeRes.ok && codeRes.data) setDemoCode(codeRes.data.demoCode);
      setStep('verification');
    } else if (!res.data.profile.birthdate) {
      setStep('birthdate');
    } else {
      setStep('profile');
    }
  };

  const handleResendCode = async () => {
    if (resendCooldown > 0) return;
    setError(null);
    setBusy(true);
    const res = await localAuthService.requestVerificationCode();
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Impossible de générer un nouveau code.');
      return;
    }
    setDemoCode(res.data.demoCode);
    setResendCooldown(20);
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (codeInput.trim().length !== 6) {
      setError('Saisissez le code à 6 chiffres.');
      return;
    }
    setBusy(true);
    const res = await localAuthService.verifyCode(codeInput);
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Code invalide.');
      return;
    }
    onAccountChange(res.data);
    setStep('birthdate');
  };

  const handleBirthdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const d = birthDay.padStart(2, '0');
    const m = birthMonth.padStart(2, '0');
    const y = birthYear.trim();
    if (!/^\d{4}$/.test(y)) {
      setError('Indiquez votre année de naissance à 4 chiffres.');
      return;
    }
    const iso = `${y}-${m}-${d}`;
    const computed = calculateAgeFromBirthdate(iso);
    if (computed === null) {
      setError('Cette date n’est pas valide. Vérifiez le jour, le mois et l’année.');
      return;
    }
    if (computed < 18) {
      setError(
        'Vous devez avoir au moins 18 ans pour vous inscrire sur Entre Nous.',
      );
      return;
    }

    setBusy(true);
    if (account?.authProvider === 'firebase') {
      const updated: UserAccount = {
        ...account,
        profile: { ...account.profile, birthdate: iso, age: computed },
      };
      try {
        await syncFirebasePrivateUser(updated);
        setBusy(false);
        onAccountChange(updated);
        setStep('gender');
      } catch {
        setBusy(false);
        setError('Impossible d’enregistrer votre date de naissance. Vérifiez votre connexion.');
      }
      return;
    }
    const res = await localProfileService.updateBirthdate(iso);
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Erreur lors de la validation.');
      return;
    }
    onAccountChange(res.data);
    setStep('gender');
  };

  const handleGenderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (gender === 'personnalise' && customGender.trim().length < 2) {
      setError('Merci de préciser votre genre ou de choisir une autre option.');
      return;
    }
    setBusy(true);
    if (account?.authProvider === 'firebase') {
      const updated: UserAccount = {
        ...account,
        profile: {
          ...account.profile,
          gender,
          customGender: gender === 'personnalise' ? customGender.trim() : undefined,
        },
        privacy: { ...account.privacy, showGenderOnProfile },
      };
      try {
        await syncFirebasePrivateUser(updated);
        setBusy(false);
        onAccountChange(updated);
        setStep('preferences');
      } catch {
        setBusy(false);
        setError('Impossible d’enregistrer votre choix de genre. Vérifiez votre connexion.');
      }
      return;
    }
    const res = await localProfileService.updateGender(
      gender,
      customGender,
      showGenderOnProfile,
    );
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Impossible d’enregistrer ce choix.');
      return;
    }
    onAccountChange(res.data);
    setStep('preferences');
  };

  const toggleSeeking = (val: SeekingPreference) => {
    if (val === 'tous') {
      setSeeking(['tous']);
      return;
    }
    const withoutAll = seeking.filter((item) => item !== 'tous');
    if (withoutAll.includes(val)) {
      const next = withoutAll.filter((item) => item !== val);
      setSeeking(next.length === 0 ? ['tous'] : next);
    } else {
      setSeeking([...withoutAll, val]);
    }
  };

  const handlePreferencesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const safeMin = Math.max(18, Math.min(ageMin, ageMax));
    const safeMax = Math.max(safeMin, ageMax);
    const prefs: EncounterPreferences = {
      seeking,
      ageMin: safeMin,
      ageMax: safeMax,
      maxDistanceKm,
      intent,
    };
    setBusy(true);
    if (account?.authProvider === 'firebase') {
      const updated: UserAccount = { ...account, preferences: prefs };
      try {
        await syncFirebasePrivateUser(updated);
        setBusy(false);
        onAccountChange(updated);
        setStep('profile');
      } catch {
        setBusy(false);
        setError('Impossible d’enregistrer vos préférences. Vérifiez votre connexion.');
      }
      return;
    }
    const res = await localProfileService.updatePreferences(prefs);
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Erreur lors de l’enregistrement des préférences.');
      return;
    }
    onAccountChange(res.data);
    setStep('profile');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setBusy(true);
    const res = await localMediaStorageService.processPhotoFile(file);
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Import impossible.');
      return;
    }
    const nextPhoto: ProfilePhoto = {
      ...res.data,
      isPrimary: photos.length === 0,
    };
    setPhotos((prev) => [...prev, nextPhoto]);
  };

  const handleAddPresetPhoto = (preset: { id: string; label: string; url: string }) => {
    if (photos.some((p) => p.url === preset.url)) return;
    const next: ProfilePhoto = {
      id: `${preset.id}_${Date.now().toString(36)}`,
      url: preset.url,
      isPrimary: photos.length === 0,
      isVisible: true,
      source: 'preset',
      caption: preset.label,
    };
    setPhotos((prev) => [...prev, next]);
  };

  const toggleInterest = (tag: string) => {
    setInterests((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length < 8 ? [...prev, tag] : prev,
    );
  };

  const handleAddCustomInterest = () => {
    const clean = customInterest.trim();
    if (clean.length < 2) return;
    if (!interests.includes(clean) && interests.length < 8) {
      setInterests((prev) => [...prev, clean]);
    }
    setCustomInterest('');
  };

  const handleProfileSubmit = async (saveIncompleteDraft = false) => {
    setError(null);
    if (!saveIncompleteDraft) {
      if (firstName.trim().length < 2) {
        setError('Indiquez votre prénom ou pseudonyme (2 caractères minimum).');
        return;
      }
      if (city.trim().length < 2) {
        setError('Indiquez votre ville (sans adresse précise).');
        return;
      }
      if (photos.filter((p) => p.isVisible).length < 1) {
        setError('Ajoutez au moins 1 photo visible pour apparaître dans Découverte.');
        return;
      }
      if (bio.trim().length < 20) {
        setError('Rédigez une courte biographie (au moins 20 caractères) pour vous présenter.');
        return;
      }
      if (interests.length < 3) {
        setError('Sélectionnez au moins 3 centres d’intérêt.');
        return;
      }
    }

    setBusy(true);
    const profilePatch = {
      firstName: firstName.trim(),
      city: city.trim(),
      bio: bio.trim(),
      interests,
      photos,
      profession: profession.trim() || undefined,
      languages: languages.trim() || undefined,
      promptAnswer: promptAnswer.trim() || undefined,
    };

    if (account?.authProvider === 'firebase') {
      const updated: UserAccount = {
        ...account,
        onboardingCompleted: saveIncompleteDraft ? true : account.onboardingCompleted,
        profile: { ...account.profile, ...profilePatch },
      };
      try {
        await syncFirebasePrivateUser(updated);
        await syncFirebasePublicProfile(updated);
        setBusy(false);
        onAccountChange(updated);
        if (saveIncompleteDraft) {
          onFinishOnboarding(updated);
        } else {
          setStep('permissions');
        }
      } catch {
        setBusy(false);
        setError('Impossible de sauvegarder votre profil sur le serveur. Vérifiez votre connexion.');
      }
      return;
    }

    const res = await localProfileService.updateProfile(
      profilePatch,
      saveIncompleteDraft ? true : undefined,
    );
    setBusy(false);

    if (!res.ok || !res.data) {
      setError(res.error ?? 'Impossible d’enregistrer le profil.');
      return;
    }
    onAccountChange(res.data);
    if (saveIncompleteDraft) {
      onFinishOnboarding(res.data);
    } else {
      setStep('permissions');
    }
  };

  const handleRequestLocation = () => {
    setError(null);
    if (!('geolocation' in navigator)) {
      setLocationStatusMsg(
        'La géolocalisation n’est pas disponible sur cet appareil. Votre ville suffit.',
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const label = `Position autorisée localement (~${pos.coords.latitude.toFixed(1)}, ${pos.coords.longitude.toFixed(1)})`;
        setLocationStatusMsg('Localisation approximative activée avec votre accord.');
        if (account?.authProvider === 'firebase') {
          const updated: UserAccount = {
            ...account,
            permissions: {
              ...account.permissions,
              locationGranted: true,
              locationSkipped: false,
              locationLabel: label,
            },
          };
          await syncFirebasePrivateUser(updated);
          onAccountChange(updated);
          return;
        }
        const res = await localProfileService.updatePermissions({
          locationGranted: true,
          locationSkipped: false,
          locationLabel: label,
        });
        if (res.ok && res.data) onAccountChange(res.data);
      },
      () => {
        setLocationStatusMsg(
          'Autorisation refusée ou indisponible. Vous pouvez continuer sans accorder la localisation.',
        );
      },
      { timeout: 6000 },
    );
  };

  const handleRequestNotifications = async () => {
    setError(null);
    if (!('Notification' in window)) {
      setNotifStatusMsg(
        'Les notifications système ne sont pas prises en charge ici ; les alertes restent visibles dans l’application.',
      );
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      const granted = perm === 'granted';
      setNotifStatusMsg(
        granted
          ? 'Notifications autorisées dans le navigateur.'
          : 'Autorisation non accordée. Vous pouvez continuer sans notifications.',
      );
      if (account?.authProvider === 'firebase') {
        const updated: UserAccount = {
          ...account,
          permissions: {
            ...account.permissions,
            notificationsGranted: granted,
            notificationsSkipped: !granted,
          },
        };
        await syncFirebasePrivateUser(updated);
        onAccountChange(updated);
        return;
      }
      const res = await localProfileService.updatePermissions({
        notificationsGranted: granted,
        notificationsSkipped: !granted,
      });
      if (res.ok && res.data) onAccountChange(res.data);
    } catch {
      setNotifStatusMsg('Impossible d’ouvrir la demande de notification.');
    }
  };

  const handleCompletePermissions = async (skipAll = false) => {
    setBusy(true);
    const permPatch = skipAll
      ? {
          locationGranted: account?.permissions.locationGranted ?? false,
          locationSkipped: !account?.permissions.locationGranted,
          notificationsGranted: account?.permissions.notificationsGranted ?? false,
          notificationsSkipped: !account?.permissions.notificationsGranted,
        }
      : {};

    if (account?.authProvider === 'firebase') {
      const updated: UserAccount = {
        ...account,
        onboardingCompleted: true,
        permissions: { ...account.permissions, ...permPatch },
      };
      try {
        await syncFirebasePrivateUser(updated);
        await syncFirebasePublicProfile(updated);
        setBusy(false);
        onAccountChange(updated);
        onFinishOnboarding(updated);
      } catch {
        setBusy(false);
        setError('Impossible de finaliser l’inscription. Vérifiez votre connexion et réessayez.');
      }
      return;
    }

    const res = await localProfileService.updatePermissions(permPatch);
    setBusy(false);
    if (res.ok && res.data) {
      onAccountChange(res.data);
      onFinishOnboarding(res.data);
    }
  };

  const liveBirthPreviewAge =
    birthDay && birthMonth && birthYear.length === 4
      ? calculateAgeFromBirthdate(
          `${birthYear}-${birthMonth.padStart(2, '0')}-${birthDay.padStart(2, '0')}`,
        )
      : null;

  return (
    <div className="min-h-screen bg-[#FDF8F5] text-[#26141F] flex flex-col">
      {/* Top compact header */}
      <header className="sticky top-0 z-30 bg-[#FDF8F5]/95 backdrop-blur-md border-b border-[#EADFD9]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {step !== 'welcome' ? (
            <button
              type="button"
              onClick={goBack}
              aria-label="Revenir à l’écran précédent"
              className="min-w-[44px] min-h-[44px] -ml-2 inline-flex items-center gap-1.5 px-2 rounded-xl text-sm font-medium text-[#4A1C33] hover:bg-[#F7EFEA] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Retour</span>
            </button>
          ) : (
            <BrandLogo size="sm" />
          )}

          {stepIndex >= 0 ? (
            <div className="flex items-center gap-3 flex-1 max-w-xs justify-end">
              <div className="flex-1 h-2 rounded-full bg-[#EADFD9] overflow-hidden">
                <div
                  className="h-full bg-[#E86452] rounded-full transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="text-xs font-semibold text-[#6E5361] tabular-nums whitespace-nowrap">
                {stepIndex + 1} / {PROGRESS_STEPS.length}
              </span>
            </div>
          ) : step === 'login' ? (
            <span className="text-sm font-medium text-[#6E5361]">Connexion</span>
          ) : (
            <button
              type="button"
              onClick={() => setStep('login')}
              className="text-sm font-semibold text-[#4A1C33] hover:text-[#E86452] min-h-[44px] px-3 whitespace-nowrap shrink-0"
            >
              Se connecter
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col justify-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="w-full"
          >
            {/* 1. BIENVENUE */}
            {step === 'welcome' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                <div className="lg:col-span-6 order-1 lg:order-2">
                  <Welcome3DScene className="w-full h-[250px] sm:h-[340px] lg:h-[400px] border border-[#EADFD9]" />
                </div>

                <div className="lg:col-span-6 order-2 lg:order-1 space-y-6">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold tracking-wide text-[#E86452]">
                      Pour des rencontres sincères entre adultes
                    </p>
                    <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#26141F] leading-[1.15] [text-wrap:balance]">
                      Prenez le temps de faire une vraie rencontre.
                    </h1>
                    <p className="text-base text-[#6E5361] leading-relaxed max-w-xl">
                      Entre Nous privilégie la bienveillance, des profils soignés et des échanges
                      authentiques, à votre rythme et dans le respect de votre vie privée.
                    </p>
                  </div>

                  <HonestyNotice title="Messagerie réelle connectée via Firebase">
                    Connectez-vous avec Google pour créer un profil en ligne, découvrir d’autres
                    membres réels et échanger en temps réel (texte, vocal, vidéo, photo et
                    localisation). Un mode local sans compte Google reste aussi disponible.
                  </HonestyNotice>

                  {error && <ErrorAlert message={error} />}

                  <div className="space-y-3 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGoogleSignIn}
                      className="w-full min-h-[54px] px-6 rounded-2xl bg-[#E86452] hover:bg-[#D4503E] active:scale-[0.99] text-white font-semibold text-base transition-all inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
                    >
                      {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>Continuer avec Google (en ligne)</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <div className="flex flex-col sm:flex-row gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setStep('account');
                        }}
                        className="flex-1 min-h-[48px] px-5 rounded-2xl border border-[#EADFD9] bg-white hover:bg-[#F7EFEA] text-[#4A1C33] font-semibold text-sm transition-colors whitespace-nowrap"
                      >
                        Créer un compte local
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setStep('login');
                        }}
                        className="flex-1 min-h-[48px] px-5 rounded-2xl border border-[#EADFD9] bg-white hover:bg-[#F7EFEA] text-[#4A1C33] font-semibold text-sm transition-colors whitespace-nowrap"
                      >
                        Se connecter (local)
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* LOGIN */}
            {step === 'login' && (
              <div className="max-w-md mx-auto bg-white rounded-3xl border border-[#EADFD9] p-6 sm:p-8 space-y-6">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#26141F]">
                    Heureux de vous revoir
                  </h1>
                  <p className="text-sm text-[#6E5361]">
                    Connectez-vous avec l’adresse e-mail ou le numéro enregistré sur cet appareil.
                  </p>
                </div>

                {error && <ErrorAlert message={error} />}

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[48px] rounded-2xl bg-[#4A1C33] hover:bg-[#3A1428] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span>Continuer avec Google (compte en ligne)</span>
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#EADFD9]" />
                  <span className="shrink mx-3 text-xs text-[#6E5361]">ou en mode local</span>
                  <div className="flex-grow border-t border-[#EADFD9]" />
                </div>

                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label htmlFor="login-contact" className="block text-sm font-semibold mb-1.5">
                      E-mail ou téléphone
                    </label>
                    <input
                      id="login-contact"
                      type="text"
                      value={contactValue}
                      onChange={(e) => setContactValue(e.target.value)}
                      placeholder="camille@exemple.fr ou +33 6 12 34 56 78"
                      className="w-full min-h-[48px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                    />
                  </div>

                  <div>
                    <label htmlFor="login-pass" className="block text-sm font-semibold mb-1.5">
                      Mot de passe
                    </label>
                    <div className="relative">
                      <input
                        id="login-pass"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Votre mot de passe"
                        className="w-full min-h-[48px] pl-4 pr-12 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#6E5361]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[50px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Se connecter</span>
                  </button>
                </form>

                <p className="text-center text-sm text-[#6E5361]">
                  Pas encore de compte ?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep('account');
                    }}
                    className="font-semibold text-[#4A1C33] underline underline-offset-2"
                  >
                    Créer un compte
                  </button>
                </p>
              </div>
            )}

            {/* 2. CRÉATION DU COMPTE */}
            {step === 'account' && (
              <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#EADFD9] p-6 sm:p-8 space-y-6">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#26141F]">
                    Créer votre compte
                  </h1>
                  <p className="text-sm text-[#6E5361]">
                    Votre e-mail ou numéro reste strictement privé et n’est jamais visible sur votre
                    profil.
                  </p>
                </div>

                {error && <ErrorAlert message={error} />}

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[48px] rounded-2xl bg-[#4A1C33] hover:bg-[#3A1428] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span>S’inscrire avec Google (en ligne)</span>
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#EADFD9]" />
                  <span className="shrink mx-3 text-xs text-[#6E5361]">ou créer un profil local</span>
                  <div className="flex-grow border-t border-[#EADFD9]" />
                </div>

                <div className="grid grid-cols-2 gap-2 p-1 bg-[#F7EFEA] rounded-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setContactMethod('email');
                      setContactValue('');
                      setError(null);
                    }}
                    className={`min-h-[44px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                      contactMethod === 'email'
                        ? 'bg-white text-[#26141F] shadow-sm'
                        : 'text-[#6E5361] hover:text-[#26141F]'
                    }`}
                  >
                    <Mail className="w-4 h-4" />
                    <span>E-mail</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContactMethod('phone');
                      setContactValue('');
                      setError(null);
                    }}
                    className={`min-h-[44px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                      contactMethod === 'phone'
                        ? 'bg-white text-[#26141F] shadow-sm'
                        : 'text-[#6E5361] hover:text-[#26141F]'
                    }`}
                  >
                    <Phone className="w-4 h-4" />
                    <span>Téléphone</span>
                  </button>
                </div>

                <form onSubmit={handleCreateAccount} className="space-y-4">
                  <div>
                    <label htmlFor="reg-contact" className="block text-sm font-semibold mb-1.5">
                      {contactMethod === 'email' ? 'Adresse e-mail *' : 'Numéro de téléphone *'}
                    </label>
                    <input
                      id="reg-contact"
                      type={contactMethod === 'email' ? 'email' : 'tel'}
                      value={contactValue}
                      onChange={(e) => setContactValue(e.target.value)}
                      placeholder={
                        contactMethod === 'email' ? 'prenom@exemple.fr' : '+33 6 12 34 56 78'
                      }
                      className="w-full min-h-[48px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-pass" className="block text-sm font-semibold mb-1.5">
                      Mot de passe * (8 caractères min.)
                    </label>
                    <div className="relative">
                      <input
                        id="reg-pass"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Choisissez un mot de passe"
                        className="w-full min-h-[48px] pl-4 pr-12 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Masquer' : 'Afficher'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#6E5361]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-confirm" className="block text-sm font-semibold mb-1.5">
                      Confirmer le mot de passe *
                    </label>
                    <input
                      id="reg-confirm"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Saisissez à nouveau le mot de passe"
                      className="w-full min-h-[48px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                    />
                  </div>

                  <label className="flex items-start gap-3 pt-1 cursor-pointer min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={acceptTerms}
                      onChange={(e) => setAcceptTerms(e.target.checked)}
                      className="mt-1 w-5 h-5 accent-[#E86452] rounded shrink-0"
                    />
                    <span className="text-xs sm:text-sm text-[#6E5361] leading-relaxed">
                      J’ai au moins 18 ans et j’accepte les{' '}
                      <button
                        type="button"
                        onClick={() => setTermsOpen(true)}
                        className="font-semibold text-[#4A1C33] underline underline-offset-2"
                      >
                        conditions d’utilisation et la politique de confidentialité
                      </button>
                      .
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[50px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Continuer</span>
                  </button>
                </form>
              </div>
            )}

            {/* 3. VÉRIFICATION */}
            {step === 'verification' && (
              <div className="max-w-md mx-auto bg-white rounded-3xl border border-[#EADFD9] p-6 sm:p-8 space-y-6">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#26141F]">
                    Vérification du contact
                  </h1>
                  <p className="text-sm text-[#6E5361]">
                    Saisissez le code à 6 chiffres pour confirmer votre{' '}
                    {account?.contactMethod === 'phone' ? 'numéro' : 'adresse e-mail'}.
                  </p>
                </div>

                <HonestyNotice title="Aucun service SMS / e-mail connecté">
                  Ce prototype ne transmet pas de vrai message. Utilisez ce code de test généré
                  localement :{' '}
                  <strong className="font-mono text-base text-[#26141F] tracking-widest tabular-nums">
                    {demoCode || '------'}
                  </strong>
                </HonestyNotice>

                {error && <ErrorAlert message={error} />}

                <form onSubmit={handleVerifyCode} className="space-y-4">
                  <div>
                    <label htmlFor="verif-code" className="block text-sm font-semibold mb-1.5">
                      Code à 6 chiffres
                    </label>
                    <input
                      id="verif-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full min-h-[54px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-center text-2xl font-semibold tracking-[0.35em] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || codeInput.length !== 6}
                    className="w-full min-h-[50px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Valider le code</span>
                  </button>
                </form>

                <div className="flex items-center justify-between pt-2 border-t border-[#EADFD9]">
                  <span className="text-xs text-[#6E5361]">Code non reçu ?</span>
                  <button
                    type="button"
                    onClick={handleResendCode}
                    disabled={resendCooldown > 0 || busy}
                    className="min-h-[44px] px-3 rounded-xl text-sm font-semibold text-[#4A1C33] hover:bg-[#F7EFEA] disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {resendCooldown > 0
                        ? `Nouveau code (${resendCooldown}s)`
                        : 'Demander un nouveau code'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* 4. DATE DE NAISSANCE */}
            {step === 'birthdate' && (
              <div className="max-w-md mx-auto bg-white rounded-3xl border border-[#EADFD9] p-6 sm:p-8 space-y-6">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#26141F]">
                    Votre date de naissance
                  </h1>
                  <p className="text-sm text-[#6E5361]">
                    Nous vérifions que chaque membre est majeur (18 ans minimum).
                  </p>
                </div>

                {error && <ErrorAlert message={error} />}

                <form onSubmit={handleBirthdateSubmit} className="space-y-5">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="b-day" className="block text-xs font-semibold mb-1.5 text-[#6E5361]">
                        Jour
                      </label>
                      <input
                        id="b-day"
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={birthDay}
                        onChange={(e) => setBirthDay(e.target.value.replace(/\D/g, '').slice(0, 2))}
                        placeholder="14"
                        className="w-full min-h-[50px] px-3 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-center text-lg font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                      />
                    </div>
                    <div>
                      <label htmlFor="b-month" className="block text-xs font-semibold mb-1.5 text-[#6E5361]">
                        Mois
                      </label>
                      <input
                        id="b-month"
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={birthMonth}
                        onChange={(e) => setBirthMonth(e.target.value.replace(/\D/g, '').slice(0, 2))}
                        placeholder="05"
                        className="w-full min-h-[50px] px-3 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-center text-lg font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                      />
                    </div>
                    <div>
                      <label htmlFor="b-year" className="block text-xs font-semibold mb-1.5 text-[#6E5361]">
                        Année
                      </label>
                      <input
                        id="b-year"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={birthYear}
                        onChange={(e) => setBirthYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="1995"
                        className="w-full min-h-[50px] px-3 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-center text-lg font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                      />
                    </div>
                  </div>

                  {liveBirthPreviewAge !== null && liveBirthPreviewAge >= 18 && (
                    <p className="text-sm font-medium text-[#4A1C33] bg-[#F7EFEA] rounded-xl px-4 py-2.5">
                      Âge affiché sur votre profil :{' '}
                      <strong className="tabular-nums">{liveBirthPreviewAge} ans</strong>
                    </p>
                  )}

                  <div className="flex items-start gap-2.5 text-xs text-[#6E5361]">
                    <Shield className="w-4 h-4 shrink-0 text-[#4A1C33] mt-0.5" />
                    <p>
                      Votre date de naissance complète n’est jamais rendue publique ni partagée avec
                      les autres membres.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[50px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Confirmer mon âge</span>
                  </button>
                </form>
              </div>
            )}

            {/* 5. GENRE (3D INCLUSIF) */}
            {step === 'gender' && (
              <div className="max-w-2xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-5">
                  <Gender3DScene
                    selectedGender={gender}
                    className="w-full h-[180px] md:h-[260px] border border-[#EADFD9]"
                  />
                  <p className="text-xs text-[#6E5361] mt-2 text-center">
                    Représentation 3D inclusive (modifiable à tout moment)
                  </p>
                </div>

                <form
                  onSubmit={handleGenderSubmit}
                  className="md:col-span-7 bg-white rounded-3xl border border-[#EADFD9] p-6 space-y-5"
                >
                  <div className="space-y-1">
                    <h1 className="font-display text-2xl font-semibold text-[#26141F]">
                      Comment vous identifiez-vous ?
                    </h1>
                    <p className="text-sm text-[#6E5361]">
                      Choisissez l’option qui vous correspond le mieux.
                    </p>
                  </div>

                  {error && <ErrorAlert message={error} />}

                  <div className="space-y-2.5">
                    {(
                      [
                        { id: 'femme', label: 'Femme' },
                        { id: 'homme', label: 'Homme' },
                        { id: 'non-binaire', label: 'Non-binaire' },
                        { id: 'personnalise', label: 'Je préfère le préciser moi-même' },
                      ] as { id: GenderIdentity; label: string }[]
                    ).map((opt) => {
                      const active = gender === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setGender(opt.id);
                            setError(null);
                          }}
                          className={`w-full min-h-[58px] px-3.5 py-2 rounded-2xl border text-left flex items-center gap-3.5 transition-all ${
                            active
                              ? 'border-[#E86452] bg-[#FDECE9]/60 shadow-sm'
                              : 'border-[#EADFD9] bg-[#FDF8F5] hover:bg-[#F7EFEA]'
                          }`}
                        >
                          <GenderOptionEmblem gender={opt.id} active={active} />
                          <span className="flex-1 text-sm font-semibold text-[#26141F]">
                            {opt.label}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                              active
                                ? 'border-[#E86452] bg-[#E86452] text-white'
                                : 'border-[#D3C2BA]'
                            }`}
                          >
                            {active && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {gender === 'personnalise' && (
                    <div>
                      <label htmlFor="custom-gender" className="block text-xs font-semibold mb-1.5">
                        Votre précision *
                      </label>
                      <input
                        id="custom-gender"
                        type="text"
                        value={customGender}
                        onChange={(e) => setCustomGender(e.target.value)}
                        placeholder="Ex. Fluide, Agender, etc."
                        className="w-full min-h-[46px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                      />
                    </div>
                  )}

                  <label className="flex items-center gap-3 pt-1 cursor-pointer min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={!showGenderOnProfile}
                      onChange={(e) => setShowGenderOnProfile(!e.target.checked)}
                      className="w-5 h-5 accent-[#4A1C33] rounded shrink-0"
                    />
                    <span className="text-sm text-[#4A1C33]">
                      Ne pas afficher mon genre sur mon profil
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[50px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Continuer</span>
                  </button>
                </form>
              </div>
            )}

            {/* 6. PRÉFÉRENCES DE RENCONTRE */}
            {step === 'preferences' && (
              <form
                onSubmit={handlePreferencesSubmit}
                className="max-w-lg mx-auto bg-white rounded-3xl border border-[#EADFD9] p-6 sm:p-8 space-y-6"
              >
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#26141F]">
                    Qui souhaitez-vous rencontrer ?
                  </h1>
                  <p className="text-sm text-[#6E5361]">
                    Ces critères guident vos recommandations. Ils restent modifiables à tout moment.
                  </p>
                </div>

                {error && <ErrorAlert message={error} />}

                <div className="space-y-2.5">
                  <p className="text-sm font-semibold text-[#26141F]">Personnes recherchées</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        { id: 'femmes', label: 'Femmes' },
                        { id: 'hommes', label: 'Hommes' },
                        { id: 'non-binaires', label: 'Personnes non-binaires' },
                        { id: 'tous', label: 'Tout le monde' },
                      ] as { id: SeekingPreference; label: string }[]
                    ).map((opt) => {
                      const active = seeking.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleSeeking(opt.id)}
                          className={`min-h-[48px] px-3.5 py-2 rounded-2xl border text-sm font-semibold flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'border-[#E86452] bg-[#FDECE9] text-[#4A1C33]'
                              : 'border-[#EADFD9] bg-[#FDF8F5] text-[#6E5361] hover:bg-[#F7EFEA]'
                          }`}
                        >
                          <span className="text-left leading-snug">{opt.label}</span>
                          {active && <Check className="w-4 h-4 text-[#E86452] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold">Tranche d’âge</span>
                    <span className="font-semibold text-[#4A1C33] tabular-nums">
                      {ageMin} – {ageMax} ans
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="pref-min" className="text-xs text-[#6E5361] block mb-1">
                        Âge minimum
                      </label>
                      <input
                        id="pref-min"
                        type="range"
                        min={18}
                        max={75}
                        value={ageMin}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setAgeMin(v);
                          if (v > ageMax) setAgeMax(v);
                        }}
                        className="w-full accent-[#E86452]"
                      />
                    </div>
                    <div>
                      <label htmlFor="pref-max" className="text-xs text-[#6E5361] block mb-1">
                        Âge maximum
                      </label>
                      <input
                        id="pref-max"
                        type="range"
                        min={18}
                        max={80}
                        value={ageMax}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setAgeMax(v);
                          if (v < ageMin) setAgeMin(v);
                        }}
                        className="w-full accent-[#E86452]"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold">Distance maximale</span>
                    <span className="font-semibold text-[#4A1C33] tabular-nums">
                      {maxDistanceKm} km
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={maxDistanceKm}
                    onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                    className="w-full accent-[#E86452]"
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-semibold">Votre intention</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'serieuse', label: 'Une relation durable' },
                        { id: 'decouvrir', label: 'Apprendre à se connaître' },
                        { id: 'spontane', label: 'Rencontres spontanées' },
                        { id: 'a-definir', label: 'À définir ensemble' },
                      ] as { id: RelationshipIntent; label: string }[]
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setIntent(item.id)}
                        className={`min-h-[44px] px-3.5 rounded-xl border text-sm font-medium text-left transition-colors ${
                          intent === item.id
                            ? 'border-[#4A1C33] bg-[#4A1C33] text-white'
                            : 'border-[#EADFD9] bg-[#FDF8F5] text-[#4A1C33]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[50px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Enregistrer et continuer</span>
                </button>
              </form>
            )}

            {/* 7. PROFIL */}
            {step === 'profile' && (
              <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-[#EADFD9] p-6 sm:p-8 space-y-6">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#26141F]">
                    Présentez-vous
                  </h1>
                  <p className="text-sm text-[#6E5361]">
                    Les champs marqués d’un astérisque (*) sont requis pour apparaître dans
                    Découverte. Les autres sont facultatifs.
                  </p>
                </div>

                {error && <ErrorAlert message={error} />}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="prof-name" className="block text-sm font-semibold mb-1.5">
                      Prénom ou pseudonyme *
                    </label>
                    <input
                      id="prof-name"
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Ex. Claire"
                      className="w-full min-h-[48px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-city" className="block text-sm font-semibold mb-1.5">
                      Ville * (sans adresse exacte)
                    </label>
                    <input
                      id="prof-city"
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Ex. Paris, Lyon, Bordeaux…"
                      className="w-full min-h-[48px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                    />
                  </div>
                </div>

                {/* Photos */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      Vos photos * ({photos.filter((p) => p.isVisible).length} visible
                      {photos.filter((p) => p.isVisible).length > 1 ? 's' : ''})
                    </span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#F7EFEA] hover:bg-[#EADFD9] text-xs font-semibold text-[#4A1C33] inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Importer une photo</span>
                    </button>
                  </div>

                  {photos.length > 0 ? (
                    <div className="grid grid-cols-3 gap-3">
                      {photos.map((photo) => (
                        <div
                          key={photo.id}
                          className="relative rounded-2xl overflow-hidden border border-[#EADFD9] aspect-[3/4] bg-[#F7EFEA]"
                        >
                          <SafeImage
                            src={photo.url}
                            alt="Photo de profil"
                            className={`w-full h-full object-cover ${
                              photo.isVisible ? '' : 'opacity-40 grayscale'
                            }`}
                          />
                          <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setPhotos((prev) =>
                                  prev.map((p) => ({
                                    ...p,
                                    isPrimary: p.id === photo.id,
                                  })),
                                )
                              }
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                                photo.isPrimary
                                  ? 'bg-[#E86452] text-white'
                                  : 'bg-[#26141F]/75 text-white'
                              }`}
                            >
                              {photo.isPrimary ? 'Principale' : 'Définir'}
                            </button>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={
                                  photo.isVisible ? 'Masquer cette photo' : 'Afficher cette photo'
                                }
                                onClick={() =>
                                  setPhotos((prev) =>
                                    prev.map((p) =>
                                      p.id === photo.id ? { ...p, isVisible: !p.isVisible } : p,
                                    ),
                                  )
                                }
                                className="w-7 h-7 rounded-lg bg-[#26141F]/75 text-white flex items-center justify-center"
                              >
                                {photo.isVisible ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                aria-label="Supprimer cette photo"
                                onClick={() =>
                                  setPhotos((prev) => {
                                    const filtered = prev.filter((p) => p.id !== photo.id);
                                    if (filtered.length > 0 && !filtered.some((p) => p.isPrimary)) {
                                      filtered[0].isPrimary = true;
                                    }
                                    return filtered;
                                  })
                                }
                                className="w-7 h-7 rounded-lg bg-[#26141F]/75 text-white flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-[#D3C2BA] bg-[#FDF8F5] p-4 text-center space-y-2">
                      <Camera className="w-6 h-6 text-[#6E5361] mx-auto" />
                      <p className="text-xs text-[#6E5361]">
                        Importez une photo depuis votre appareil ou sélectionnez un portrait d’essai
                        ci-dessous :
                      </p>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <p className="text-xs text-[#6E5361]">
                      Portraits de démonstration rapides (stockage local) :
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {PRESET_AVATAR_OPTIONS.map((preset) => {
                        const already = photos.some((p) => p.url === preset.url);
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            disabled={already}
                            onClick={() => handleAddPresetPhoto(preset)}
                            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] hover:bg-[#F7EFEA] text-xs font-medium disabled:opacity-45"
                          >
                            <img
                              src={preset.url}
                              alt=""
                              className="w-6 h-6 rounded-lg object-cover"
                            />
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Bio */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="prof-bio" className="text-sm font-semibold">
                      Courte biographie * (20 caractères min.)
                    </label>
                    <span className="text-xs text-[#6E5361] tabular-nums">
                      {bio.trim().length} / 300
                    </span>
                  </div>
                  <textarea
                    id="prof-bio"
                    rows={3}
                    maxLength={300}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Parlez de ce qui vous anime, de vos envies et de votre rythme de vie…"
                    className="w-full p-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                  />
                </div>

                {/* Interests */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">
                      Centres d’intérêt * (3 minimum, {interests.length}/8)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {INTEREST_OPTIONS.map((tag) => {
                      const active = interests.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleInterest(tag)}
                          className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-[#4A1C33] border-[#4A1C33] text-white'
                              : 'bg-[#FDF8F5] border-[#EADFD9] text-[#4A1C33] hover:bg-[#F7EFEA]'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={customInterest}
                      onChange={(e) => setCustomInterest(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomInterest();
                        }
                      }}
                      placeholder="Ajouter un autre centre d’intérêt…"
                      className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomInterest}
                      className="min-h-[44px] px-4 rounded-xl bg-[#F7EFEA] hover:bg-[#EADFD9] text-[#4A1C33] text-sm font-semibold inline-flex items-center gap-1"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Ajouter</span>
                    </button>
                  </div>
                </div>

                {/* Optional fields */}
                <div className="pt-3 border-t border-[#EADFD9] space-y-4">
                  <p className="text-xs font-semibold text-[#6E5361]">
                    Informations facultatives
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="prof-job" className="block text-xs font-semibold mb-1.5">
                        Profession ou activité (facultatif)
                      </label>
                      <input
                        id="prof-job"
                        type="text"
                        value={profession}
                        onChange={(e) => setProfession(e.target.value)}
                        placeholder="Ex. Graphiste, Enseignant(e)…"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prof-lang" className="block text-xs font-semibold mb-1.5">
                        Langues parlées (facultatif)
                      </label>
                      <input
                        id="prof-lang"
                        type="text"
                        value={languages}
                        onChange={(e) => setLanguages(e.target.value)}
                        placeholder="Ex. Français, Anglais"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="prof-prompt" className="block text-xs font-semibold mb-1.5">
                      Ce qui me fait sourire… (facultatif)
                    </label>
                    <input
                      id="prof-prompt"
                      type="text"
                      value={promptAnswer}
                      onChange={(e) => setPromptAnswer(e.target.value)}
                      placeholder="Ex. Un café chaud sous le soleil du matin"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleProfileSubmit(false)}
                    className="flex-1 min-h-[50px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Enregistrer mon profil</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleProfileSubmit(true)}
                    className="min-h-[50px] px-5 rounded-2xl border border-[#EADFD9] bg-[#FDF8F5] hover:bg-[#F7EFEA] text-[#6E5361] font-semibold text-sm transition-colors"
                  >
                    Compléter plus tard
                  </button>
                </div>
              </div>
            )}

            {/* 8. LOCALISATION ET NOTIFICATIONS */}
            {step === 'permissions' && (
              <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#EADFD9] p-6 sm:p-8 space-y-6">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#26141F]">
                    Votre tranquillité avant tout
                  </h1>
                  <p className="text-sm text-[#6E5361]">
                    Nous ne demandons ces autorisations que lorsque vous en avez l’utilité. Vous
                    pouvez continuer sans les accorder et les modifier plus tard.
                  </p>
                </div>

                {/* Location permission card */}
                <div className="rounded-2xl border border-[#EADFD9] bg-[#FDF8F5] p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#FDECE9] text-[#E86452] flex items-center justify-center shrink-0">
                      <MapPin className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-semibold text-sm text-[#26141F]">
                        Distance approximative
                      </h2>
                      <p className="text-xs text-[#6E5361] leading-relaxed">
                        Sert uniquement à estimer la distance en kilomètres avec les personnes
                        proches. Votre position exacte n’est jamais montrée aux autres membres.
                      </p>
                    </div>
                  </div>
                  {locationStatusMsg && (
                    <p className="text-xs font-medium text-[#4A1C33] bg-white px-3 py-2 rounded-xl border border-[#EADFD9]">
                      {locationStatusMsg}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleRequestLocation}
                      className="min-h-[44px] px-4 rounded-xl bg-[#4A1C33] hover:bg-[#3A1428] text-white text-xs font-semibold transition-colors"
                    >
                      Autoriser la localisation
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLocationStatusMsg(
                          'Votre ville saisie dans le profil sera utilisée sans géolocalisation.',
                        )
                      }
                      className="min-h-[44px] px-4 rounded-xl border border-[#EADFD9] bg-white text-xs font-semibold text-[#6E5361]"
                    >
                      Rester sur ma ville
                    </button>
                  </div>
                </div>

                {/* Notification permission card */}
                <div className="rounded-2xl border border-[#EADFD9] bg-[#FDF8F5] p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#FDECE9] text-[#E86452] flex items-center justify-center shrink-0">
                      <Bell className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-semibold text-sm text-[#26141F]">
                        Alertes de correspondance et messages
                      </h2>
                      <p className="text-xs text-[#6E5361] leading-relaxed">
                        Permet de vous prévenir discrètement lorsqu’une personne vous répond ou lors
                        d’une nouvelle correspondance.
                      </p>
                    </div>
                  </div>
                  {notifStatusMsg && (
                    <p className="text-xs font-medium text-[#4A1C33] bg-white px-3 py-2 rounded-xl border border-[#EADFD9]">
                      {notifStatusMsg}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleRequestNotifications}
                      className="min-h-[44px] px-4 rounded-xl bg-[#4A1C33] hover:bg-[#3A1428] text-white text-xs font-semibold transition-colors"
                    >
                      Activer les alertes
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setNotifStatusMsg('Aucune notification navigateur ne sera envoyée.')
                      }
                      className="min-h-[44px] px-4 rounded-xl border border-[#EADFD9] bg-white text-xs font-semibold text-[#6E5361]"
                    >
                      Ne pas activer
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCompletePermissions(false)}
                    className="w-full min-h-[52px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <HeartHandshake className="w-4 h-4" />
                    )}
                    <span>Découvrir des profils</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCompletePermissions(true)}
                    className="w-full min-h-[44px] rounded-xl text-xs font-semibold text-[#6E5361] hover:text-[#26141F]"
                  >
                    Continuer sans accorder ces autorisations
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <TermsModal open={termsOpen} onClose={() => setTermsOpen(false)} />
    </div>
  );
};
