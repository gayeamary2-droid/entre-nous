import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  MessageCircle,
  PauseCircle,
  RefreshCw,
  RotateCcw,
  ShieldBan,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {
  fetchFirebaseDiscoveryProfiles,
  recordFirebaseSwipe,
  syncFirebasePrivateUser,
  syncFirebasePublicProfile,
} from '../../services/firebaseAdapter';
import { localDiscoveryService, localProfileService } from '../../services/localAdapter';
import type { DiscoveryProfile, MatchRecord, SwipeAction, UserAccount } from '../../types/app';
import { ErrorAlert, HonestyNotice, SafeImage } from '../common/BrandLogo';
import { ReportBlockModal } from '../safety/ReportBlockModal';

interface DiscoverViewProps {
  account: UserAccount;
  onAccountChange: (account: UserAccount) => void;
  onOpenProfileEditor: () => void;
  onOpenPreferences: () => void;
  onOpenMatchChat: (matchId: string) => void;
  onMatchesUpdated: () => void;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  account,
  onAccountChange,
  onOpenProfileEditor,
  onOpenPreferences,
  onOpenMatchChat,
  onMatchesUpdated,
}) => {
  const [profiles, setProfiles] = useState<DiscoveryProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [feedbackStamp, setFeedbackStamp] = useState<SwipeAction | null>(null);
  const [includeLocalDemo, setIncludeLocalDemo] = useState(false);
  const [matchBanner, setMatchBanner] = useState<{
    profile: DiscoveryProfile;
    match: MatchRecord;
  } | null>(null);
  const [safetyModal, setSafetyModal] = useState<{
    mode: 'report' | 'block';
    profile: DiscoveryProfile;
  } | null>(null);

  const isFirebase = account.authProvider === 'firebase';
  const completeness = localProfileService.isProfileComplete(account);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (isFirebase) {
      try {
        const real = await fetchFirebaseDiscoveryProfiles(account);
        if (real.length > 0 || !includeLocalDemo) {
          setProfiles(real);
          setPhotoIdx(0);
          setLoading(false);
          return;
        }
        const demoRes = await localDiscoveryService.getCompatibleProfiles(account);
        setProfiles(demoRes.ok && demoRes.data ? demoRes.data : []);
        setPhotoIdx(0);
        setLoading(false);
      } catch (err) {
        setLoading(false);
        setError(
          err instanceof Error ? err.message : 'Impossible de charger les membres en ligne.',
        );
      }
      return;
    }

    const res = await localDiscoveryService.getCompatibleProfiles(account);
    setLoading(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Impossible de charger les profils compatibles.');
      return;
    }
    setProfiles(res.data);
    setPhotoIdx(0);
  }, [account, isFirebase, includeLocalDemo]);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const currentProfile = profiles[0] ?? null;

  const handleAction = async (action: SwipeAction) => {
    if (!currentProfile || feedbackStamp) return;
    setFeedbackStamp(action);

    window.setTimeout(async () => {
      if (isFirebase && currentProfile.source === 'firebase') {
        try {
          const res = await recordFirebaseSwipe(account, currentProfile, action);
          setFeedbackStamp(null);
          setProfiles((prev) => prev.slice(1));
          setPhotoIdx(0);
          if (res.matched && res.match) {
            onMatchesUpdated();
            setMatchBanner({ profile: currentProfile, match: res.match });
          }
        } catch (err) {
          setFeedbackStamp(null);
          setError(err instanceof Error ? err.message : 'Impossible d’enregistrer votre choix.');
        }
        return;
      }

      const res = await localDiscoveryService.recordSwipe(account, currentProfile, action);
      setFeedbackStamp(null);

      if (!res.ok) {
        setError(res.error ?? 'Action impossible pour le moment.');
        return;
      }

      setProfiles((prev) => prev.slice(1));
      setPhotoIdx(0);

      if (res.data?.matched && res.data.match) {
        onMatchesUpdated();
        setMatchBanner({ profile: currentProfile, match: res.data.match });
      }
    }, 220);
  };

  const handleResumeDiscovery = async () => {
    if (isFirebase) {
      const updated: UserAccount = {
        ...account,
        privacy: { ...account.privacy, pauseDiscovery: false },
      };
      await syncFirebasePrivateUser(updated);
      await syncFirebasePublicProfile(updated);
      onAccountChange(updated);
      return;
    }
    const res = await localProfileService.updatePrivacy({ pauseDiscovery: false });
    if (res.ok && res.data) onAccountChange(res.data);
  };

  const handleResetDemo = async () => {
    await localDiscoveryService.resetDemoDiscovery();
    loadProfiles();
  };

  const intentLabel: Record<DiscoveryProfile['intent'], string> = {
    serieuse: 'Relation durable',
    decouvrir: 'Apprendre à se connaître',
    spontane: 'Rencontres spontanées',
    'a-definir': 'À définir ensemble',
  };

  const genderText = (p: DiscoveryProfile) => {
    if (p.gender === 'femme') return 'Femme';
    if (p.gender === 'homme') return 'Homme';
    return p.customGenderLabel || 'Non-binaire';
  };

  return (
    <div className="space-y-4">
      {/* Incomplete profile warning */}
      {!completeness.complete && (
        <div className="rounded-2xl border border-[#D9822B]/35 bg-[#FFF7EC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B45E0C] shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold text-[#26141F]">Votre profil est encore incomplet</p>
              <p className="text-xs text-[#6E5361] mt-0.5">
                À compléter pour être visible par les autres membres :{' '}
                {completeness.missingFields.join(', ')}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenProfileEditor}
            className="min-h-[40px] px-4 rounded-xl bg-[#4A1C33] text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Compléter mon profil
          </button>
        </div>
      )}

      {account.privacy.pauseDiscovery ? (
        <div className="bg-white rounded-3xl border border-[#EADFD9] p-8 text-center space-y-4 max-w-lg mx-auto my-6">
          <div className="w-14 h-14 rounded-2xl bg-[#F7EFEA] text-[#4A1C33] flex items-center justify-center mx-auto">
            <PauseCircle className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-semibold text-[#26141F]">
              Découverte en pause
            </h2>
            <p className="text-sm text-[#6E5361] leading-relaxed">
              Votre profil est actuellement masqué de la découverte. Vos correspondances existantes
              restent accessibles dans Messages.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResumeDiscovery}
            className="min-h-[48px] px-6 rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white text-sm font-semibold transition-colors"
          >
            Réactiver la découverte
          </button>
        </div>
      ) : loading ? (
        <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-[#EADFD9] overflow-hidden animate-pulse">
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-6 h-[380px] sm:h-[440px] bg-[#F2E5DF]" />
            <div className="md:col-span-6 p-6 space-y-4">
              <div className="h-7 w-40 bg-[#F2E5DF] rounded-lg" />
              <div className="h-4 w-56 bg-[#F2E5DF] rounded-lg" />
              <div className="h-24 w-full bg-[#F2E5DF] rounded-xl" />
              <div className="h-10 w-full bg-[#F2E5DF] rounded-xl mt-8" />
            </div>
          </div>
        </div>
      ) : error ? (
        <div className="max-w-lg mx-auto py-8">
          <ErrorAlert message={error} onRetry={loadProfiles} />
        </div>
      ) : !currentProfile ? (
        <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#EADFD9] p-8 text-center space-y-5 my-4">
          <div className="w-14 h-14 rounded-2xl bg-[#FDECE9] text-[#E86452] flex items-center justify-center mx-auto">
            <UserCheck className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-semibold text-[#26141F]">
              Aucun nouveau profil pour le moment
            </h2>
            <p className="text-sm text-[#6E5361] leading-relaxed">
              {isFirebase
                ? 'Aucun autre membre inscrit ne correspond encore à vos critères actuels. Invitez un autre compte à s’inscrire pour échanger de vrais messages en temps réel, ou élargissez vos critères.'
                : `Vous avez parcouru les profils correspondant à vos critères actuels (${account.preferences.ageMin}–${account.preferences.ageMax} ans).`}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center flex-wrap">
            <button
              type="button"
              onClick={loadProfiles}
              className="min-h-[46px] px-5 rounded-2xl bg-[#E86452] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Actualiser</span>
            </button>
            <button
              type="button"
              onClick={onOpenPreferences}
              className="min-h-[46px] px-5 rounded-2xl bg-[#4A1C33] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Élargir mes critères</span>
            </button>
            {isFirebase ? (
              <button
                type="button"
                onClick={() => setIncludeLocalDemo(true)}
                className="min-h-[46px] px-5 rounded-2xl border border-[#EADFD9] bg-[#FDF8F5] text-[#4A1C33] text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Voir profils d’exemple locaux</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleResetDemo}
                className="min-h-[46px] px-5 rounded-2xl border border-[#EADFD9] bg-[#FDF8F5] text-[#4A1C33] text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Revoir les profils d’exemple</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {isFirebase && currentProfile.source !== 'firebase' && (
            <div className="max-w-4xl mx-auto">
              <HonestyNotice title="Profil d’exemple local">
                Ce profil est un exemple local pour tester l’interface. Dès qu’un autre utilisateur
                réel crée son profil en ligne, il apparaît ici automatiquement.
              </HonestyNotice>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.article
              key={currentProfile.id}
              initial={{ opacity: 0, scale: 0.98, y: 12 }}
              animate={{
                opacity: feedbackStamp ? 0.45 : 1,
                scale: 1,
                x:
                  feedbackStamp === 'pass'
                    ? -48
                    : feedbackStamp === 'like' || feedbackStamp === 'superlike'
                      ? 48
                      : 0,
                y: feedbackStamp === 'superlike' ? -18 : 0,
              }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-4xl mx-auto bg-white rounded-3xl border border-[#EADFD9] overflow-hidden shadow-sm"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
                {/* Photo stage */}
                <div className="md:col-span-6 relative min-h-[380px] sm:min-h-[460px] bg-[#26141F]">
                  <SafeImage
                    src={currentProfile.photos[photoIdx] ?? currentProfile.photos[0]}
                    alt={`Portrait de ${currentProfile.firstName}`}
                    fallbackLabel={currentProfile.firstName}
                    className="w-full h-full object-cover absolute inset-0"
                  />

                  {currentProfile.photos.length > 1 && (
                    <div className="absolute top-3 inset-x-3 flex gap-1.5 z-10">
                      {currentProfile.photos.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          aria-label={`Afficher la photo ${idx + 1}`}
                          onClick={() => setPhotoIdx(idx)}
                          className={`h-1.5 flex-1 rounded-full transition-colors ${
                            idx === photoIdx ? 'bg-white' : 'bg-white/40'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {currentProfile.photos.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Photo précédente"
                        onClick={() =>
                          setPhotoIdx((i) => (i > 0 ? i - 1 : currentProfile.photos.length - 1))
                        }
                        className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/35 text-white flex items-center justify-center hover:bg-black/55"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Photo suivante"
                        onClick={() =>
                          setPhotoIdx((i) => (i + 1) % currentProfile.photos.length)
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/35 text-white flex items-center justify-center hover:bg-black/55"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}

                  {feedbackStamp && (
                    <div
                      className={`absolute top-8 left-6 px-4 py-1.5 rounded-xl border-2 font-display text-xl font-bold tracking-wide -rotate-6 bg-white/95 shadow-md ${
                        feedbackStamp === 'pass'
                          ? 'border-[#6E5361] text-[#6E5361]'
                          : feedbackStamp === 'superlike'
                            ? 'border-[#D9822B] text-[#B45E0C]'
                            : 'border-[#E86452] text-[#E86452]'
                      }`}
                    >
                      {feedbackStamp === 'pass'
                        ? 'Passé'
                        : feedbackStamp === 'superlike'
                          ? 'Super Like'
                          : 'J’aime'}
                    </div>
                  )}

                  <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 via-black/35 to-transparent md:hidden pointer-events-none" />
                  <div className="absolute bottom-4 left-4 right-4 text-white md:hidden">
                    <h2 className="font-display text-2xl font-semibold">
                      {currentProfile.firstName},{' '}
                      <span className="tabular-nums">{currentProfile.age}</span>
                    </h2>
                    <p className="text-xs text-white/90 mt-0.5">
                      {currentProfile.city}
                      {currentProfile.source === 'firebase' ? ' · Membre en ligne' : ` · à ${currentProfile.distanceKm} km`}
                      {' · '}
                      {genderText(currentProfile)}
                    </p>
                  </div>
                </div>

                {/* Details & Thumb Actions */}
                <div className="md:col-span-6 p-5 sm:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="hidden md:block">
                        <h2 className="font-display text-3xl font-semibold text-[#26141F]">
                          {currentProfile.firstName},{' '}
                          <span className="tabular-nums">{currentProfile.age}</span>
                        </h2>
                        <p className="text-sm text-[#6E5361] mt-1">
                          {currentProfile.city}
                          <span aria-hidden="true"> · </span>
                          {currentProfile.source === 'firebase' ? (
                            <span>Membre en ligne</span>
                          ) : (
                            <span className="tabular-nums">à {currentProfile.distanceKm} km</span>
                          )}
                          <span aria-hidden="true"> · </span>
                          {genderText(currentProfile)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          onClick={() =>
                            setSafetyModal({ mode: 'report', profile: currentProfile })
                          }
                          aria-label={`Signaler ${currentProfile.firstName}`}
                          title="Signaler ce profil"
                          className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#FDECE9] text-[#6E5361] hover:text-[#C93B2B] flex items-center justify-center transition-colors"
                        >
                          <Flag className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSafetyModal({ mode: 'block', profile: currentProfile })
                          }
                          aria-label={`Bloquer ${currentProfile.firstName}`}
                          title="Bloquer ce profil"
                          className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#F7EFEA] text-[#6E5361] hover:text-[#26141F] flex items-center justify-center transition-colors"
                        >
                          <ShieldBan className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs font-medium text-[#6E5361]">
                      {intentLabel[currentProfile.intent]}
                      {currentProfile.profession ? ` · ${currentProfile.profession}` : ''}
                      {currentProfile.languages ? ` · ${currentProfile.languages}` : ''}
                      {currentProfile.hasLikedCurrentUser && currentProfile.source === 'firebase'
                        ? ' · Vous a déjà aimé'
                        : ''}
                    </p>

                    <p className="text-sm sm:text-base text-[#26141F] leading-relaxed">
                      {currentProfile.bio}
                    </p>

                    {currentProfile.promptAnswer && (
                      <div className="rounded-2xl bg-[#FDF8F5] border border-[#EADFD9] p-3.5 space-y-1">
                        <p className="text-xs font-semibold text-[#6E5361]">
                          {currentProfile.promptQuestion}
                        </p>
                        <p className="text-sm text-[#4A1C33] font-medium">
                          {currentProfile.promptAnswer}
                        </p>
                      </div>
                    )}

                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#6E5361]">Centres d’intérêt</p>
                      <p className="text-sm text-[#4A1C33] leading-relaxed">
                        {currentProfile.interests.join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#EADFD9] flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => handleAction('pass')}
                      aria-label={`Passer le profil de ${currentProfile.firstName}`}
                      className="min-w-[60px] min-h-[60px] rounded-full border border-[#EADFD9] bg-[#FDF8F5] hover:bg-[#F7EFEA] active:scale-95 text-[#6E5361] flex flex-col items-center justify-center transition-all"
                    >
                      <X className="w-6 h-6" />
                      <span className="text-[10px] font-semibold mt-0.5">Passer</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAction('superlike')}
                      aria-label={`Envoyer un Super Like à ${currentProfile.firstName}`}
                      className="min-w-[60px] min-h-[60px] rounded-full border border-[#D9822B]/35 bg-[#FFF7EC] hover:bg-[#FDEBD3] active:scale-95 text-[#B45E0C] flex flex-col items-center justify-center transition-all"
                    >
                      <Sparkles className="w-5 h-5" />
                      <span className="text-[10px] font-semibold mt-0.5">Super</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAction('like')}
                      aria-label={`Aimer le profil de ${currentProfile.firstName}`}
                      className="min-w-[72px] min-h-[64px] px-5 rounded-full bg-[#E86452] hover:bg-[#D4503E] active:scale-95 text-white flex flex-col items-center justify-center shadow-sm transition-all"
                    >
                      <Heart className="w-6 h-6 fill-current" />
                      <span className="text-[10px] font-semibold mt-0.5">J’aime</span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.article>
          </AnimatePresence>
        </div>
      )}

      {matchBanner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#26141F]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="match-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-sm bg-[#FDF8F5] rounded-3xl border border-[#EADFD9] p-6 text-center space-y-5 shadow-xl"
          >
            <div className="w-20 h-20 rounded-full overflow-hidden mx-auto border-4 border-[#E86452]">
              <SafeImage
                src={matchBanner.profile.photos[0]}
                alt={matchBanner.profile.firstName}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#E86452]">Intérêt réciproque</p>
              <h2 id="match-title" className="font-display text-2xl font-semibold text-[#26141F]">
                Correspondance avec {matchBanner.profile.firstName} !
              </h2>
              <p className="text-sm text-[#6E5361]">
                Vous pouvez dès maintenant démarrer la conversation dans l’espace Messages.
              </p>
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  const id = matchBanner.match.id;
                  setMatchBanner(null);
                  onOpenMatchChat(id);
                }}
                className="w-full min-h-[48px] rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm inline-flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Écrire à {matchBanner.profile.firstName}</span>
              </button>
              <button
                type="button"
                onClick={() => setMatchBanner(null)}
                className="w-full min-h-[44px] rounded-xl text-sm font-semibold text-[#4A1C33] hover:bg-[#F7EFEA]"
              >
                Continuer à découvrir
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {safetyModal && (
        <ReportBlockModal
          open
          account={account}
          mode={safetyModal.mode}
          profileId={safetyModal.profile.id}
          profileName={safetyModal.profile.firstName}
          onClose={() => setSafetyModal(null)}
          onCompleted={() => {
            setSafetyModal(null);
            loadProfiles();
            onMatchesUpdated();
          }}
        />
      )}
    </div>
  );
};
