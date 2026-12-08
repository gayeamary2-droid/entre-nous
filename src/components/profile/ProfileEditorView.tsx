import React, { useRef, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { INTEREST_OPTIONS, PRESET_AVATAR_OPTIONS } from '../../data/seedProfiles';
import {
  syncFirebasePrivateUser,
  syncFirebasePublicProfile,
} from '../../services/firebaseAdapter';
import { localMediaStorageService, localProfileService } from '../../services/localAdapter';
import type {
  GenderIdentity,
  ProfilePhoto,
  RelationshipIntent,
  SeekingPreference,
  UserAccount,
} from '../../types/app';
import { ErrorAlert, SafeImage } from '../common/BrandLogo';

interface ProfileEditorViewProps {
  account: UserAccount;
  initialSection?: 'profile' | 'preferences';
  onAccountChange: (account: UserAccount) => void;
}

export const ProfileEditorView: React.FC<ProfileEditorViewProps> = ({
  account,
  initialSection = 'profile',
  onAccountChange,
}) => {
  const [section, setSection] = useState<'profile' | 'preferences'>(initialSection);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  // Profile fields
  const [firstName, setFirstName] = useState(account.profile.firstName);
  const [city, setCity] = useState(account.profile.city);
  const [bio, setBio] = useState(account.profile.bio);
  const [gender, setGender] = useState<GenderIdentity>(account.profile.gender);
  const [customGender, setCustomGender] = useState(account.profile.customGender ?? '');
  const [showGender, setShowGender] = useState(account.privacy.showGenderOnProfile);
  const [interests, setInterests] = useState<string[]>(account.profile.interests);
  const [customInterest, setCustomInterest] = useState('');
  const [photos, setPhotos] = useState<ProfilePhoto[]>(account.profile.photos);
  const [profession, setProfession] = useState(account.profile.profession ?? '');
  const [languages, setLanguages] = useState(account.profile.languages ?? '');
  const [promptAnswer, setPromptAnswer] = useState(account.profile.promptAnswer ?? '');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Preferences fields
  const [seeking, setSeeking] = useState<SeekingPreference[]>(account.preferences.seeking);
  const [ageMin, setAgeMin] = useState(account.preferences.ageMin);
  const [ageMax, setAgeMax] = useState(account.preferences.ageMax);
  const [maxDistanceKm, setMaxDistanceKm] = useState(account.preferences.maxDistanceKm);
  const [intent, setIntent] = useState<RelationshipIntent>(account.preferences.intent);

  const primaryPhoto =
    photos.find((p) => p.isPrimary && p.isVisible) ??
    photos.find((p) => p.isVisible) ??
    photos[0];

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setBusy(true);
    const res = await localMediaStorageService.processPhotoFile(file);
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Impossible d’importer la photo.');
      return;
    }
    setPhotos((prev) => [...prev, { ...res.data!, isPrimary: prev.length === 0 }]);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);

    if (firstName.trim().length < 2) {
      setError('Indiquez votre prénom ou pseudonyme.');
      return;
    }
    if (city.trim().length < 2) {
      setError('Indiquez votre ville.');
      return;
    }
    if (photos.filter((p) => p.isVisible).length < 1) {
      setError('Gardez au moins 1 photo visible sur votre profil.');
      return;
    }
    if (bio.trim().length < 20) {
      setError('Votre biographie doit contenir au moins 20 caractères.');
      return;
    }
    if (interests.length < 3) {
      setError('Sélectionnez au moins 3 centres d’intérêt.');
      return;
    }

    setBusy(true);

    if (account.authProvider === 'firebase') {
      const updated: UserAccount = {
        ...account,
        privacy: {
          ...account.privacy,
          showGenderOnProfile: showGender,
        },
        profile: {
          ...account.profile,
          firstName: firstName.trim(),
          city: city.trim(),
          bio: bio.trim(),
          gender,
          customGender: gender === 'personnalise' ? customGender.trim() : undefined,
          interests,
          photos,
          profession: profession.trim() || undefined,
          languages: languages.trim() || undefined,
          promptAnswer: promptAnswer.trim() || undefined,
        },
      };
      try {
        await syncFirebasePrivateUser(updated);
        await syncFirebasePublicProfile(updated);
        setBusy(false);
        onAccountChange(updated);
        setSavedMsg('Profil enregistré et synchronisé.');
      } catch (err) {
        setBusy(false);
        setError(
          err instanceof Error ? err.message : 'Impossible de synchroniser le profil.',
        );
      }
      return;
    }

    const gRes = await localProfileService.updateGender(gender, customGender, showGender);
    if (!gRes.ok) {
      setBusy(false);
      setError(gRes.error ?? 'Erreur de mise à jour.');
      return;
    }
    const pRes = await localProfileService.updateProfile(
      {
        firstName: firstName.trim(),
        city: city.trim(),
        bio: bio.trim(),
        interests,
        photos,
        profession: profession.trim() || undefined,
        languages: languages.trim() || undefined,
        promptAnswer: promptAnswer.trim() || undefined,
      },
      true,
    );
    setBusy(false);
    if (!pRes.ok || !pRes.data) {
      setError(pRes.error ?? 'Impossible d’enregistrer le profil.');
      return;
    }
    onAccountChange(pRes.data);
    setSavedMsg('Profil enregistré.');
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    setBusy(true);

    const nextPrefs = {
      seeking,
      ageMin: Math.max(18, Math.min(ageMin, ageMax)),
      ageMax: Math.max(ageMin, ageMax),
      maxDistanceKm,
      intent,
    };

    if (account.authProvider === 'firebase') {
      const updated: UserAccount = {
        ...account,
        preferences: nextPrefs,
      };
      try {
        await syncFirebasePrivateUser(updated);
        await syncFirebasePublicProfile(updated);
        setBusy(false);
        onAccountChange(updated);
        setSavedMsg('Préférences de rencontre mises à jour.');
      } catch (err) {
        setBusy(false);
        setError(
          err instanceof Error ? err.message : 'Impossible de mettre à jour les préférences.',
        );
      }
      return;
    }

    const res = await localProfileService.updatePreferences(nextPrefs);
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Impossible d’enregistrer les préférences.');
      return;
    }
    onAccountChange(res.data);
    setSavedMsg('Préférences de rencontre mises à jour.');
  };

  const toggleSeeking = (val: SeekingPreference) => {
    if (val === 'tous') {
      setSeeking(['tous']);
      return;
    }
    const withoutAll = seeking.filter((s) => s !== 'tous');
    if (withoutAll.includes(val)) {
      const next = withoutAll.filter((s) => s !== val);
      setSeeking(next.length === 0 ? ['tous'] : next);
    } else {
      setSeeking([...withoutAll, val]);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-section switcher */}
      <div className="flex items-center gap-2 p-1 bg-[#F7EFEA] rounded-2xl max-w-md">
        <button
          type="button"
          onClick={() => {
            setSection('profile');
            setSavedMsg(null);
            setError(null);
          }}
          className={`flex-1 min-h-[44px] rounded-xl text-sm font-semibold transition-colors ${
            section === 'profile'
              ? 'bg-white text-[#26141F] shadow-sm'
              : 'text-[#6E5361] hover:text-[#26141F]'
          }`}
        >
          Mon profil & photos
        </button>
        <button
          type="button"
          onClick={() => {
            setSection('preferences');
            setSavedMsg(null);
            setError(null);
          }}
          className={`flex-1 min-h-[44px] rounded-xl text-sm font-semibold transition-colors ${
            section === 'preferences'
              ? 'bg-white text-[#26141F] shadow-sm'
              : 'text-[#6E5361] hover:text-[#26141F]'
          }`}
        >
          Mes préférences
        </button>
      </div>

      {error && <ErrorAlert message={error} />}
      {savedMsg && (
        <div
          role="status"
          className="rounded-2xl border border-[#4A1C33]/20 bg-[#F7EFEA] px-4 py-3 text-sm font-medium text-[#4A1C33] flex items-center gap-2"
        >
          <Check className="w-4 h-4 text-[#E86452]" />
          <span>{savedMsg}</span>
        </div>
      )}

      {section === 'profile' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Public preview card */}
          <aside className="lg:col-span-4 bg-white rounded-3xl border border-[#EADFD9] overflow-hidden">
            <div className="aspect-[3/4] bg-[#F7EFEA] relative">
              <SafeImage
                src={primaryPhoto?.url ?? ''}
                alt="Aperçu photo principale"
                fallbackLabel={firstName || 'Aucune photo visible'}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-5 space-y-2.5">
              <h3 className="font-display text-xl font-semibold text-[#26141F]">
                {firstName || 'Votre prénom'}
                {account.profile.age ? `, ${account.profile.age}` : ''}
              </h3>
              <p className="text-xs text-[#6E5361]">
                {city || 'Ville'}
                {account.privacy.showApproximateDistance ? ' · distance approx.' : ''}
                {showGender
                  ? ` · ${
                      gender === 'personnalise'
                        ? customGender || 'Précisé'
                        : gender === 'femme'
                          ? 'Femme'
                          : gender === 'homme'
                            ? 'Homme'
                            : 'Non-binaire'
                    }`
                  : ''}
              </p>
              <p className="text-sm text-[#4A1C33] leading-relaxed">
                {bio || 'Votre biographie apparaîtra ici.'}
              </p>
              <div className="pt-2 border-t border-[#EADFD9] flex items-start gap-2 text-xs text-[#6E5361]">
                <ShieldCheck className="w-4 h-4 text-[#E86452] shrink-0 mt-0.5" />
                <span>
                  Aperçu public : votre e-mail, téléphone et date de naissance complète restent
                  cachés.
                </span>
              </div>
            </div>
          </aside>

          {/* Edit form */}
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-8 bg-white rounded-3xl border border-[#EADFD9] p-5 sm:p-7 space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="edit-name" className="block text-sm font-semibold mb-1.5">
                  Prénom ou pseudonyme *
                </label>
                <input
                  id="edit-name"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-city" className="block text-sm font-semibold mb-1.5">
                  Ville *
                </label>
                <input
                  id="edit-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm"
                />
              </div>
            </div>

            {/* Photos manager */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Contrôle des photos *</span>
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
                  <span>Ajouter une photo</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="relative rounded-2xl overflow-hidden border border-[#EADFD9] aspect-[3/4] bg-[#F7EFEA]"
                  >
                    <SafeImage
                      src={photo.url}
                      alt="Photo personnelle"
                      className={`w-full h-full object-cover ${
                        photo.isVisible ? '' : 'opacity-40 grayscale'
                      }`}
                    />
                    <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPhotos((prev) =>
                            prev.map((p) => ({ ...p, isPrimary: p.id === photo.id })),
                          )
                        }
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                          photo.isPrimary
                            ? 'bg-[#E86452] text-white'
                            : 'bg-[#26141F]/75 text-white'
                        }`}
                      >
                        {photo.isPrimary ? 'Principale' : 'Choisir'}
                      </button>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setPhotos((prev) =>
                              prev.map((p) =>
                                p.id === photo.id ? { ...p, isVisible: !p.isVisible } : p,
                              ),
                            )
                          }
                          aria-label={photo.isVisible ? 'Masquer la photo' : 'Afficher la photo'}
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
                          onClick={() =>
                            setPhotos((prev) => prev.filter((p) => p.id !== photo.id))
                          }
                          aria-label="Supprimer la photo"
                          className="w-7 h-7 rounded-lg bg-[#26141F]/75 text-white flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                {PRESET_AVATAR_OPTIONS.map((preset) => {
                  const exists = photos.some((p) => p.url === preset.url);
                  if (exists) return null;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setPhotos((prev) => [
                          ...prev,
                          {
                            id: `${preset.id}_${Date.now().toString(36)}`,
                            url: preset.url,
                            isPrimary: prev.length === 0,
                            isVisible: true,
                            source: 'preset',
                          },
                        ])
                      }
                      className="text-xs px-2.5 py-1.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] hover:bg-[#F7EFEA]"
                    >
                      + {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Gender */}
            <div className="space-y-2.5">
              <span className="block text-sm font-semibold">Genre</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'femme', label: 'Femme' },
                    { id: 'homme', label: 'Homme' },
                    { id: 'non-binaire', label: 'Non-binaire' },
                    { id: 'personnalise', label: 'Préciser' },
                  ] as { id: GenderIdentity; label: string }[]
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGender(g.id)}
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold ${
                      gender === g.id
                        ? 'border-[#E86452] bg-[#FDECE9] text-[#4A1C33]'
                        : 'border-[#EADFD9] bg-[#FDF8F5] text-[#6E5361]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
              {gender === 'personnalise' && (
                <input
                  type="text"
                  value={customGender}
                  onChange={(e) => setCustomGender(e.target.value)}
                  placeholder="Précisez votre genre"
                  className="w-full min-h-[44px] px-4 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm"
                />
              )}
              <label className="flex items-center gap-2.5 text-xs text-[#4A1C33] cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  checked={showGender}
                  onChange={(e) => setShowGender(e.target.checked)}
                  className="w-4 h-4 accent-[#4A1C33]"
                />
                <span>Afficher mon genre sur mon profil public</span>
              </label>
            </div>

            {/* Bio */}
            <div>
              <label htmlFor="edit-bio" className="block text-sm font-semibold mb-1.5">
                Biographie *
              </label>
              <textarea
                id="edit-bio"
                rows={3}
                maxLength={300}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full p-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm"
              />
            </div>

            {/* Interests */}
            <div className="space-y-2">
              <span className="block text-sm font-semibold">
                Centres d’intérêt * ({interests.length}/8)
              </span>
              <div className="flex flex-wrap gap-2">
                {INTEREST_OPTIONS.map((tag) => {
                  const active = interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setInterests((prev) =>
                          prev.includes(tag)
                            ? prev.filter((t) => t !== tag)
                            : prev.length < 8
                              ? [...prev, tag]
                              : prev,
                        )
                      }
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border ${
                        active
                          ? 'bg-[#4A1C33] border-[#4A1C33] text-white'
                          : 'bg-[#FDF8F5] border-[#EADFD9] text-[#4A1C33]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customInterest}
                  onChange={(e) => setCustomInterest(e.target.value)}
                  placeholder="Autre centre d’intérêt…"
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = customInterest.trim();
                    if (clean.length >= 2 && !interests.includes(clean) && interests.length < 8) {
                      setInterests((p) => [...p, clean]);
                      setCustomInterest('');
                    }
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F7EFEA] text-xs font-semibold text-[#4A1C33] inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </div>
            </div>

            {/* Optional info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#EADFD9]">
              <div>
                <label htmlFor="edit-prof" className="block text-xs font-semibold mb-1">
                  Profession (facultatif)
                </label>
                <input
                  id="edit-prof"
                  type="text"
                  value={profession}
                  onChange={(e) => setProfession(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-lang" className="block text-xs font-semibold mb-1">
                  Langues (facultatif)
                </label>
                <input
                  id="edit-lang"
                  type="text"
                  value={languages}
                  onChange={(e) => setLanguages(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="edit-prompt" className="block text-xs font-semibold mb-1">
                  Ce qui me fait sourire… (facultatif)
                </label>
                <input
                  id="edit-prompt"
                  type="text"
                  value={promptAnswer}
                  onChange={(e) => setPromptAnswer(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#EADFD9] bg-[#FDF8F5] text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[50px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm inline-flex items-center justify-center gap-2"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Enregistrer les modifications</span>
            </button>
          </form>
        </div>
      ) : (
        <form
          onSubmit={handleSavePreferences}
          className="max-w-xl bg-white rounded-3xl border border-[#EADFD9] p-6 space-y-6"
        >
          <h2 className="font-display text-2xl font-semibold text-[#26141F]">
            Préférences de rencontre
          </h2>

          <div className="space-y-2">
            <span className="block text-sm font-semibold">Je souhaite rencontrer</span>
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
                    className={`min-h-[46px] px-3.5 rounded-xl border text-sm font-semibold flex items-center justify-between ${
                      active
                        ? 'border-[#E86452] bg-[#FDECE9] text-[#4A1C33]'
                        : 'border-[#EADFD9] bg-[#FDF8F5] text-[#6E5361]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && <Check className="w-4 h-4 text-[#E86452]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm font-semibold">
              <span>Tranche d’âge</span>
              <span className="tabular-nums text-[#4A1C33]">
                {ageMin} – {ageMax} ans
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <input
                type="range"
                min={18}
                max={75}
                value={ageMin}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setAgeMin(v);
                  if (v > ageMax) setAgeMax(v);
                }}
                className="accent-[#E86452]"
              />
              <input
                type="range"
                min={18}
                max={80}
                value={ageMax}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setAgeMax(v);
                  if (v < ageMin) setAgeMin(v);
                }}
                className="accent-[#E86452]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm font-semibold">
              <span>Distance maximale</span>
              <span className="tabular-nums text-[#4A1C33]">{maxDistanceKm} km</span>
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
            <span className="block text-sm font-semibold">Intention</span>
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
                  className={`min-h-[44px] px-3.5 rounded-xl border text-sm font-medium text-left ${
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
            className="w-full min-h-[50px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm inline-flex items-center justify-center gap-2"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Mettre à jour mes préférences</span>
          </button>
        </form>
      )}
    </div>
  );
};
