import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Compass,
  ExternalLink,
  Flag,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  Send,
  ShieldBan,
  Sparkles,
  Square,
  Video as VideoIcon,
  X,
} from 'lucide-react';
import { DISCOVERY_PROFILES } from '../../data/seedProfiles';
import {
  sendFirebaseMessage,
  subscribeFirebaseMatches,
  subscribeFirebaseMessages,
} from '../../services/firebaseAdapter';
import { localMessagingService } from '../../services/localAdapter';
import {
  blobToDataUrl,
  compressImageFileToDataUrl,
  isSafeMediaUrl,
  prepareVideoFileForMessage,
  requestBrowserLocation,
} from '../../services/mediaHelpers';
import type {
  ChatMessage,
  DiscoveryProfile,
  MatchRecord,
  MessageLocation,
  MessageType,
  UserAccount,
} from '../../types/app';
import { ErrorAlert, HonestyNotice, SafeImage } from '../common/BrandLogo';
import { ReportBlockModal } from '../safety/ReportBlockModal';

interface MatchesMessagesViewProps {
  account: UserAccount;
  selectedMatchId: string | null;
  onSelectMatch: (matchId: string | null) => void;
  onGoToDiscover: () => void;
  onMatchesUpdated: () => void;
}

type PendingAttachment =
  | {
      type: 'image' | 'video' | 'audio';
      mediaDataUrl: string;
      mediaMimeType: string;
      mediaDurationSec?: number;
      label: string;
    }
  | {
      type: 'location';
      location: MessageLocation;
      label: string;
    };

const MAX_AUDIO_SECONDS = 30;

function formatDuration(seconds?: number): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const MatchesMessagesView: React.FC<MatchesMessagesViewProps> = ({
  account,
  selectedMatchId,
  onSelectMatch,
  onGoToDiscover,
  onMatchesUpdated,
}) => {
  const isFirebase = account.authProvider === 'firebase';

  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [preparingMedia, setPreparingMedia] = useState(false);
  const [simulatingReply, setSimulatingReply] = useState(false);
  const [justSentNotice, setJustSentNotice] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [locationConsentOpen, setLocationConsentOpen] = useState(false);
  const [fetchingLocation, setFetchingLocation] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const safetyProfile = useRef<DiscoveryProfile | null>(null);
  const [safetyModal, setSafetyModal] = useState<{
    mode: 'report' | 'block';
    profile: DiscoveryProfile;
  } | null>(null);

  const stopRecordingTracks = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      stopRecordingTracks();
    };
  }, [stopRecordingTracks]);

  const loadLocalMatches = useCallback(async () => {
    setLoadingMatches(true);
    setError(null);
    const res = await localMessagingService.getMatches();
    setLoadingMatches(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Impossible de charger vos correspondances.');
      return;
    }
    setMatches(res.data);
  }, []);

  // Subscribe to Firebase matches OR load local matches
  useEffect(() => {
    if (isFirebase) {
      setLoadingMatches(true);
      setError(null);
      const unsub = subscribeFirebaseMatches(
        account.id,
        (fbMatches) => {
          setMatches(fbMatches);
          setLoadingMatches(false);
          onMatchesUpdated();
        },
        (err) => {
          setLoadingMatches(false);
          setError(err.message || 'Impossible de synchroniser vos correspondances.');
        },
      );
      return () => unsub();
    }

    loadLocalMatches();
  }, [isFirebase, account.id, loadLocalMatches, onMatchesUpdated]);

  const activeMatch = matches.find((m) => m.id === selectedMatchId) ?? null;
  const activeProfile: DiscoveryProfile | null = activeMatch
    ? activeMatch.partnerProfile ??
      DISCOVERY_PROFILES.find((p) => p.id === activeMatch.profileId) ??
      null
    : null;
  safetyProfile.current = activeProfile;

  const loadLocalThread = useCallback(
    async (matchId: string) => {
      setLoadingMessages(true);
      setError(null);
      const res = await localMessagingService.getMessages(matchId);
      setLoadingMessages(false);
      if (!res.ok || !res.data) {
        setError(res.error ?? 'Impossible de charger les messages.');
        return;
      }
      setMessages(res.data);
      await localMessagingService.markMatchRead(matchId);
      setMatches((prev) =>
        prev.map((m) => (m.id === matchId ? { ...m, unreadCount: 0 } : m)),
      );
      onMatchesUpdated();
    },
    [onMatchesUpdated],
  );

  // Subscribe to active thread (Firebase onSnapshot or local)
  useEffect(() => {
    setPendingAttachment(null);
    setMediaError(null);
    setLocationConsentOpen(false);
    if (!selectedMatchId) {
      setMessages([]);
      return;
    }

    if (isFirebase) {
      setLoadingMessages(true);
      setError(null);
      const unsub = subscribeFirebaseMessages(
        selectedMatchId,
        account.id,
        (fbMsgs) => {
          setMessages(fbMsgs);
          setLoadingMessages(false);
        },
        (err) => {
          setLoadingMessages(false);
          setError(err.message || 'Impossible de lire les messages en temps réel.');
        },
      );
      return () => unsub();
    }

    loadLocalThread(selectedMatchId);
  }, [selectedMatchId, isFirebase, account.id, loadLocalThread]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMediaError(null);
    setPreparingMedia(true);
    const res = await compressImageFileToDataUrl(file, 720, 0.78, 350000);
    setPreparingMedia(false);
    if (!res.ok) {
      setMediaError(res.error);
      return;
    }
    setPendingAttachment({
      type: 'image',
      mediaDataUrl: res.dataUrl,
      mediaMimeType: 'image/jpeg',
      label: file.name || 'Photo prête à envoyer',
    });
  };

  const handleVideoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMediaError(null);
    setPreparingMedia(true);
    const res = await prepareVideoFileForMessage(file, 520 * 1024);
    setPreparingMedia(false);
    if (!res.ok) {
      setMediaError(res.error);
      return;
    }
    setPendingAttachment({
      type: 'video',
      mediaDataUrl: res.dataUrl,
      mediaMimeType: res.mimeType,
      label: file.name || 'Vidéo prête à envoyer',
    });
  };

  const stopVoiceRecording = useCallback((cancel = false) => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) {
      stopRecordingTracks();
      setIsRecording(false);
      return;
    }
    if (cancel) {
      recorder.ondataavailable = null;
      recorder.onstop = () => {
        stopRecordingTracks();
      };
    }
    if (recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopRecordingTracks();
    }
    setIsRecording(false);
  }, [stopRecordingTracks]);

  const handleToggleVoiceRecording = async () => {
    setMediaError(null);
    if (isRecording) {
      stopVoiceRecording(false);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMediaError('L’enregistrement vocal n’est pas pris en charge par ce navigateur.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg',
      ];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const durationSec = Math.max(
          1,
          Math.min(MAX_AUDIO_SECONDS, Math.round((Date.now() - recordStartRef.current) / 1000)),
        );
        const finalMime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        stopRecordingTracks();

        if (blob.size < 100) {
          setMediaError('Enregistrement trop court.');
          return;
        }
        if (blob.size > 520 * 1024) {
          setMediaError('Le message vocal dépasse 520 Ko. Essayez un message plus court.');
          return;
        }

        try {
          setPreparingMedia(true);
          const dataUrl = await blobToDataUrl(blob);
          setPreparingMedia(false);
          if (dataUrl.length > 740000) {
            setMediaError('Le message vocal dépasse la taille autorisée (740 Ko).');
            return;
          }
          setPendingAttachment({
            type: 'audio',
            mediaDataUrl: dataUrl,
            mediaMimeType: finalMime,
            mediaDurationSec: durationSec,
            label: `Message vocal (${formatDuration(durationSec)})`,
          });
        } catch {
          setPreparingMedia(false);
          setMediaError('Impossible de finaliser le message vocal.');
        }
      };

      recordStartRef.current = Date.now();
      setRecordingSec(0);
      setIsRecording(true);
      recorder.start(250);

      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordStartRef.current) / 1000);
        setRecordingSec(elapsed);
        if (elapsed >= MAX_AUDIO_SECONDS) {
          stopVoiceRecording(false);
        }
      }, 400);
    } catch {
      stopRecordingTracks();
      setIsRecording(false);
      setMediaError(
        'Accès au microphone refusé ou indisponible. Vérifiez les permissions de votre navigateur.',
      );
    }
  };

  const handleConfirmLocationShare = async () => {
    setMediaError(null);
    setFetchingLocation(true);
    const res = await requestBrowserLocation();
    setFetchingLocation(false);
    setLocationConsentOpen(false);
    if (!res.ok) {
      setMediaError(res.error);
      return;
    }
    const label = account.profile.city
      ? `Environs de ${account.profile.city}`
      : 'Position approximative';
    setPendingAttachment({
      type: 'location',
      location: {
        lat: res.lat,
        lng: res.lng,
        label,
      },
      label,
    });
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch || sending) return;
    if (!pendingAttachment && !draft.trim()) return;

    const payload: {
      type: MessageType;
      text: string;
      mediaDataUrl?: string;
      mediaMimeType?: string;
      mediaDurationSec?: number;
      location?: MessageLocation;
    } = pendingAttachment
      ? pendingAttachment.type === 'location'
        ? {
            type: 'location',
            text: draft.trim(),
            location: pendingAttachment.location,
          }
        : {
            type: pendingAttachment.type,
            text: draft.trim(),
            mediaDataUrl: pendingAttachment.mediaDataUrl,
            mediaMimeType: pendingAttachment.mediaMimeType,
            mediaDurationSec: pendingAttachment.mediaDurationSec,
          }
      : {
          type: 'text',
          text: draft.trim(),
        };

    setSending(true);
    setError(null);
    setMediaError(null);

    if (isFirebase && activeMatch.source === 'firebase') {
      try {
        await sendFirebaseMessage(activeMatch.id, account.id, payload);
        setSending(false);
        setDraft('');
        setPendingAttachment(null);
        setJustSentNotice(true);
        window.setTimeout(() => setJustSentNotice(false), 2600);
      } catch (err) {
        setSending(false);
        setError(
          err instanceof Error
            ? 'Échec de l’envoi vers le serveur. Vérifiez votre connexion.'
            : 'Échec de l’envoi du message.',
        );
      }
      return;
    }

    const res = await localMessagingService.sendMessage(activeMatch.id, payload);
    setSending(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Échec de l’envoi du message.');
      return;
    }
    setMessages((prev) => [...prev, res.data!]);
    setDraft('');
    setPendingAttachment(null);
    setJustSentNotice(true);
    window.setTimeout(() => setJustSentNotice(false), 2600);
  };

  const handleSimulateReply = async () => {
    if (!activeMatch || !activeProfile || simulatingReply) return;
    setSimulatingReply(true);
    setError(null);
    const res = await localMessagingService.requestDemoReply(activeMatch.id, activeProfile);
    setSimulatingReply(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Impossible de générer une réponse de test.');
      return;
    }
    setMessages((prev) => [...prev, res.data!]);
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const getMatchPreviewLabel = (m: MatchRecord): string => {
    if (m.lastMessageText) return m.lastMessageText;
    return m.actionUsed === 'superlike' ? 'Super Like' : 'Correspondance';
  };

  if (loadingMatches) {
    return (
      <div className="bg-white rounded-3xl border border-[#EADFD9] p-8 flex items-center justify-center gap-3 text-sm text-[#6E5361]">
        <Loader2 className="w-5 h-5 animate-spin text-[#E86452]" />
        <span>Chargement de vos correspondances…</span>
      </div>
    );
  }

  const visibleMatches = matches.filter((m) =>
    Boolean(m.partnerProfile ?? DISCOVERY_PROFILES.find((p) => p.id === m.profileId)),
  );

  if (error && visibleMatches.length === 0) {
    return (
      <div className="max-w-lg mx-auto py-6">
        <ErrorAlert message={error} onRetry={isFirebase ? undefined : loadLocalMatches} />
      </div>
    );
  }

  if (visibleMatches.length === 0) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#EADFD9] p-8 text-center space-y-5 my-4">
        <div className="w-14 h-14 rounded-2xl bg-[#FDECE9] text-[#E86452] flex items-center justify-center mx-auto">
          <MessageCircle className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-semibold text-[#26141F]">
            Aucune correspondance pour l’instant
          </h2>
          <p className="text-sm text-[#6E5361] leading-relaxed">
            Lorsqu’une personne que vous appréciez vous apprécie en retour, votre discussion
            apparaîtra ici en temps réel.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToDiscover}
          className="min-h-[48px] px-6 rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
        >
          <Compass className="w-4 h-4" />
          <span>Explorer Découverte</span>
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Match list column (hidden on mobile when a chat is open) */}
      <aside
        className={`lg:col-span-5 bg-white rounded-3xl border border-[#EADFD9] overflow-hidden flex flex-col ${
          selectedMatchId ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="px-5 py-4 border-b border-[#EADFD9]">
          <h2 className="font-display text-xl font-semibold text-[#26141F]">
            Correspondances ({visibleMatches.length})
          </h2>
          <p className="text-xs text-[#6E5361] mt-0.5">
            {isFirebase
              ? 'Synchronisé en temps réel entre membres connectés.'
              : 'Vos échanges restent privés sur cet appareil.'}
          </p>
        </div>

        <div className="divide-y divide-[#EADFD9]">
          {visibleMatches.map((m) => {
            const prof =
              m.partnerProfile ?? DISCOVERY_PROFILES.find((p) => p.id === m.profileId);
            if (!prof) return null;
            const active = m.id === selectedMatchId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m.id)}
                className={`w-full min-h-[76px] px-5 py-3.5 flex items-center gap-3.5 text-left transition-colors ${
                  active ? 'bg-[#FDECE9]/55' : 'hover:bg-[#FDF8F5]'
                }`}
              >
                <div className="w-14 h-14 rounded-2xl overflow-hidden shrink-0 border border-[#EADFD9]">
                  <SafeImage
                    src={prof.photos[0]}
                    alt={prof.firstName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-base text-[#26141F] truncate">
                      {prof.firstName}, <span className="tabular-nums">{prof.age}</span>
                    </span>
                    {m.unreadCount > 0 && (
                      <span className="text-xs font-semibold text-[#E86452] tabular-nums shrink-0">
                        {m.unreadCount} nouveau
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#6E5361] truncate mt-0.5">
                    {prof.city} · {getMatchPreviewLabel(m)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Active Chat Thread */}
      <section
        className={`lg:col-span-7 bg-white rounded-3xl border border-[#EADFD9] flex flex-col min-h-[520px] max-h-[78vh] overflow-hidden ${
          selectedMatchId ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {!activeMatch || !activeProfile ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
            <MessageCircle className="w-8 h-8 text-[#D3C2BA]" />
            <p className="font-display text-lg font-semibold text-[#26141F]">
              Sélectionnez une conversation
            </p>
            <p className="text-sm text-[#6E5361]">
              Choisissez une correspondance à gauche pour lire et envoyer des messages, vocaux,
              photos, vidéos ou votre position.
            </p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="px-4 sm:px-5 py-3 border-b border-[#EADFD9] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectMatch(null)}
                  aria-label="Revenir aux correspondances"
                  className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-[#F7EFEA] text-[#4A1C33]"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0 border border-[#EADFD9]">
                  <SafeImage
                    src={activeProfile.photos[0]}
                    alt={activeProfile.firstName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-base text-[#26141F] truncate">
                    {activeProfile.firstName}, {activeProfile.age}
                  </h3>
                  <p className="text-xs text-[#6E5361] truncate">{activeProfile.city}</p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSafetyModal({ mode: 'report', profile: activeProfile })}
                  aria-label={`Signaler ${activeProfile.firstName}`}
                  className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#FDECE9] text-[#6E5361] hover:text-[#C93B2B] flex items-center justify-center"
                >
                  <Flag className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSafetyModal({ mode: 'block', profile: activeProfile })}
                  aria-label={`Bloquer ${activeProfile.firstName}`}
                  className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#F7EFEA] text-[#6E5361] hover:text-[#26141F] flex items-center justify-center"
                >
                  <ShieldBan className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Mode notice */}
            <div className="px-4 pt-3">
              {isFirebase && activeMatch.source === 'firebase' ? (
                <div className="rounded-2xl border border-[#EADFD9] bg-[#FDF8F5] px-3.5 py-2 text-xs text-[#4A1C33] flex items-center justify-between gap-2">
                  <span className="font-semibold">Messagerie temps réel connectée (Firebase)</span>
                  <span className="text-[#6E5361]">
                    Texte, vocaux, photos, vidéos et localisation approximative
                  </span>
                </div>
              ) : (
                <HonestyNotice title="Messagerie en mode démonstration locale">
                  Vos messages sont enregistrés localement. Utilisez le bouton « Tester une
                  réponse » ou essayez les messages vocaux, photos, vidéos et localisation.
                </HonestyNotice>
              )}
            </div>

            {error && (
              <div className="px-4 pt-3">
                <ErrorAlert
                  message={error}
                  onRetry={isFirebase ? undefined : () => loadLocalThread(activeMatch.id)}
                />
              </div>
            )}

            {/* Message list */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3">
              {loadingMessages ? (
                <div className="flex items-center justify-center py-8 text-sm text-[#6E5361] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Chargement des échanges…</span>
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-10 text-sm text-[#6E5361]">
                  Aucun message pour l’instant. Lancez la conversation avec{' '}
                  {activeProfile.firstName} !
                </div>
              ) : (
                messages.map((msg) => {
                  const isMe = msg.senderId === 'me';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed space-y-2 ${
                          isMe
                            ? 'bg-[#4A1C33] text-white rounded-br-md'
                            : 'bg-[#F7EFEA] text-[#26141F] rounded-bl-md'
                        }`}
                      >
                        {msg.type === 'image' && isSafeMediaUrl(msg.mediaDataUrl) && (
                          <button
                            type="button"
                            onClick={() => setLightboxImage(msg.mediaDataUrl!)}
                            className="block rounded-xl overflow-hidden border border-white/15 text-left"
                            aria-label="Agrandir la photo"
                          >
                            <img
                              src={msg.mediaDataUrl}
                              alt="Photo partagée"
                              className="max-h-60 w-auto object-cover rounded-xl"
                            />
                          </button>
                        )}

                        {msg.type === 'video' && isSafeMediaUrl(msg.mediaDataUrl) && (
                          <video
                            controls
                            playsInline
                            preload="metadata"
                            src={msg.mediaDataUrl}
                            className="rounded-xl max-h-60 w-full max-w-[280px] bg-black"
                          />
                        )}

                        {msg.type === 'audio' && isSafeMediaUrl(msg.mediaDataUrl) && (
                          <div className="space-y-1.5 min-w-[210px]">
                            <div className="flex items-center justify-between gap-2 text-xs opacity-90">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <Mic className="w-3.5 h-3.5" />
                                <span>Message vocal</span>
                              </span>
                              {typeof msg.mediaDurationSec === 'number' && (
                                <span className="tabular-nums">
                                  {formatDuration(msg.mediaDurationSec)}
                                </span>
                              )}
                            </div>
                            <audio
                              controls
                              src={msg.mediaDataUrl}
                              className="w-full max-w-[260px] h-9"
                            />
                          </div>
                        )}

                        {msg.type === 'location' &&
                          msg.location &&
                          Number.isFinite(msg.location.lat) &&
                          Number.isFinite(msg.location.lng) && (
                            <div
                              className={`rounded-xl p-3 space-y-1.5 border ${
                                isMe
                                  ? 'bg-white/10 border-white/20 text-white'
                                  : 'bg-white border-[#EADFD9] text-[#26141F]'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 text-xs font-semibold">
                                <MapPin className="w-4 h-4 text-[#E86452] shrink-0" />
                                <span>{msg.location.label || 'Position approximative'}</span>
                              </div>
                              <p className="text-[11px] opacity-80 tabular-nums">
                                Secteur approx. {msg.location.lat.toFixed(3)},{' '}
                                {msg.location.lng.toFixed(3)}
                              </p>
                              <a
                                href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(
                                  msg.location.lat.toFixed(4),
                                )}&mlon=${encodeURIComponent(
                                  msg.location.lng.toFixed(4),
                                )}#map=14/${encodeURIComponent(
                                  msg.location.lat.toFixed(4),
                                )}/${encodeURIComponent(msg.location.lng.toFixed(4))}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1 text-xs font-semibold underline ${
                                  isMe ? 'text-[#FBD8D2]' : 'text-[#E86452]'
                                }`}
                              >
                                <span>Ouvrir la carte</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          )}

                        {msg.text && <p>{msg.text}</p>}
                      </div>

                      <span className="text-[11px] text-[#6E5361] mt-1 px-1 tabular-nums inline-flex items-center gap-1">
                        {formatTime(msg.createdAt)}
                        {isMe ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <Check className="w-3 h-3 text-[#E86452]" />
                            <span>
                              {msg.deliveryStatus === 'sent' ? 'Envoyé' : 'Envoyé (local)'}
                            </span>
                          </>
                        ) : msg.isSimulatedReply ? (
                          <span>· Réponse d’exemple</span>
                        ) : null}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer & Rich Media Toolbar */}
            <div className="p-3 sm:p-4 border-t border-[#EADFD9] bg-[#FDF8F5] space-y-2.5">
              {mediaError && <ErrorAlert message={mediaError} />}

              {justSentNotice && (
                <p className="text-xs font-medium text-[#4A1C33] px-1">
                  {isFirebase && activeMatch.source === 'firebase'
                    ? 'Message envoyé en temps réel.'
                    : 'Message envoyé et sauvegardé localement.'}
                </p>
              )}

              {/* Explicit Location Consent Banner */}
              {locationConsentOpen && (
                <div className="rounded-2xl border border-[#EADFD9] bg-white p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#E86452] shrink-0 mt-0.5" />
                    <div className="text-xs text-[#4A1C33] leading-relaxed">
                      <p className="font-semibold text-[#26141F]">
                        Partager votre position approximative ?
                      </p>
                      <p className="text-[#6E5361] mt-0.5">
                        Votre navigateur demandera l’accès à votre localisation. Seules des
                        coordonnées arrondies (~100 m) sont envoyées dans ce fil.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setLocationConsentOpen(false)}
                      className="min-h-[38px] px-3 rounded-xl border border-[#EADFD9] text-xs font-semibold text-[#4A1C33]"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      disabled={fetchingLocation}
                      onClick={handleConfirmLocationShare}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#4A1C33] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {fetchingLocation && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Autoriser et joindre</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Live Voice Recording Indicator */}
              {isRecording && (
                <div className="rounded-2xl border border-[#E86452] bg-[#FDECE9] px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#4A1C33]">
                    <Mic className="w-4 h-4 text-[#C93B2B] animate-pulse" />
                    <span>Enregistrement vocal…</span>
                    <span className="tabular-nums text-[#C93B2B]">
                      {formatDuration(recordingSec)} / 0:{MAX_AUDIO_SECONDS}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(true)}
                      className="min-h-[36px] px-2.5 rounded-xl border border-[#EADFD9] bg-white text-xs font-semibold text-[#6E5361]"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(false)}
                      className="min-h-[36px] px-3 rounded-xl bg-[#C93B2B] text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Terminer</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Pending Attachment Preview */}
              {pendingAttachment && (
                <div className="rounded-2xl border border-[#EADFD9] bg-white p-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {pendingAttachment.type === 'image' && (
                      <img
                        src={pendingAttachment.mediaDataUrl}
                        alt="Aperçu"
                        className="w-12 h-12 rounded-xl object-cover shrink-0 border border-[#EADFD9]"
                      />
                    )}
                    {pendingAttachment.type === 'video' && (
                      <video
                        src={pendingAttachment.mediaDataUrl}
                        className="w-12 h-12 rounded-xl object-cover shrink-0 bg-black"
                      />
                    )}
                    {pendingAttachment.type === 'audio' && (
                      <audio controls src={pendingAttachment.mediaDataUrl} className="h-8 max-w-[210px]" />
                    )}
                    {pendingAttachment.type === 'location' && (
                      <div className="w-10 h-10 rounded-xl bg-[#FDECE9] text-[#E86452] flex items-center justify-center shrink-0">
                        <MapPin className="w-5 h-5" />
                      </div>
                    )}
                    <span className="text-xs font-medium text-[#26141F] truncate">
                      {pendingAttachment.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingAttachment(null)}
                    aria-label="Retirer la pièce jointe"
                    className="min-w-[38px] min-h-[38px] rounded-xl hover:bg-[#F7EFEA] text-[#6E5361] flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Hidden file inputs */}
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelect}
                className="hidden"
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                onChange={handleVideoSelect}
                className="hidden"
              />

              {/* Rich Media Action Icons + Message Form */}
              <form onSubmit={handleSend} className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={preparingMedia || isRecording}
                    onClick={() => photoInputRef.current?.click()}
                    aria-label="Envoyer une photo"
                    title="Envoyer une photo"
                    className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border border-[#EADFD9] bg-white hover:bg-[#FDECE9] text-[#4A1C33] inline-flex items-center justify-center gap-1.5 text-xs font-semibold disabled:opacity-50"
                  >
                    <ImageIcon className="w-4 h-4 text-[#E86452]" />
                    <span className="hidden sm:inline">Photo</span>
                  </button>

                  <button
                    type="button"
                    disabled={preparingMedia || isRecording}
                    onClick={() => videoInputRef.current?.click()}
                    aria-label="Envoyer une vidéo"
                    title="Envoyer une vidéo courte"
                    className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border border-[#EADFD9] bg-white hover:bg-[#FDECE9] text-[#4A1C33] inline-flex items-center justify-center gap-1.5 text-xs font-semibold disabled:opacity-50"
                  >
                    <VideoIcon className="w-4 h-4 text-[#E86452]" />
                    <span className="hidden sm:inline">Vidéo</span>
                  </button>

                  <button
                    type="button"
                    disabled={preparingMedia}
                    onClick={handleToggleVoiceRecording}
                    aria-label={isRecording ? 'Arrêter le vocal' : 'Enregistrer un vocal'}
                    title="Envoyer un message vocal"
                    className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                      isRecording
                        ? 'border-[#C93B2B] bg-[#FDECE9] text-[#9E2619]'
                        : 'border-[#EADFD9] bg-white hover:bg-[#FDECE9] text-[#4A1C33]'
                    }`}
                  >
                    <Mic className="w-4 h-4 text-[#E86452]" />
                    <span className="hidden sm:inline">Vocal</span>
                  </button>

                  <button
                    type="button"
                    disabled={preparingMedia || isRecording}
                    onClick={() => setLocationConsentOpen((v) => !v)}
                    aria-label="Partager ma localisation"
                    title="Partager ma localisation approximative"
                    className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                      locationConsentOpen
                        ? 'border-[#E86452] bg-[#FDECE9] text-[#4A1C33]'
                        : 'border-[#EADFD9] bg-white hover:bg-[#FDECE9] text-[#4A1C33]'
                    }`}
                  >
                    <MapPin className="w-4 h-4 text-[#E86452]" />
                    <span className="hidden sm:inline">Localisation</span>
                  </button>

                  {preparingMedia && (
                    <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-[#6E5361]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E86452]" />
                      <span>Préparation…</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      pendingAttachment
                        ? 'Ajouter une légende (facultatif)…'
                        : `Écrire un message à ${activeProfile.firstName}…`
                    }
                    className="flex-1 min-h-[46px] px-4 rounded-2xl border border-[#EADFD9] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
                  />
                  <button
                    type="submit"
                    disabled={(!draft.trim() && !pendingAttachment) || sending || isRecording}
                    aria-label="Envoyer le message"
                    className="min-w-[48px] min-h-[46px] px-4 rounded-2xl bg-[#E86452] hover:bg-[#D4503E] text-white font-semibold text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-45"
                  >
                    {sending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </form>

              {(!isFirebase || activeMatch.source !== 'firebase') && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={simulatingReply}
                    onClick={handleSimulateReply}
                    className="text-xs font-semibold text-[#4A1C33] hover:text-[#E86452] min-h-[36px] px-2 inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {simulatingReply
                        ? 'Génération d’une réponse locale…'
                        : `Tester une réponse de ${activeProfile.firstName}`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </section>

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
            onSelectMatch(null);
            if (!isFirebase) {
              loadLocalMatches();
            }
            onMatchesUpdated();
          }}
        />
      )}

      {/* Lightbox photo viewer */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-[#26141F]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Fermer la photo"
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white text-[#26141F] flex items-center justify-center shadow-lg"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Photo agrandie"
            className="max-h-[85vh] max-w-full rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
