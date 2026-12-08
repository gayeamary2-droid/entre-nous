import React, { useEffect, useState } from 'react';
import {
  Bell,
  Lock,
  LogOut,
  MapPin,
  ServerCog,
  ShieldBan,
  ShieldCheck,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { DISCOVERY_PROFILES } from '../../data/seedProfiles';
import {
  deleteFirebaseAccountData,
  fetchFirebaseBlockedIds,
  logoutFirebase,
  syncFirebasePrivateUser,
  syncFirebasePublicProfile,
  unblockFirebaseProfile,
} from '../../services/firebaseAdapter';
import {
  localAuthService,
  localProfileService,
  localSafetyService,
  serviceDiagnostics,
} from '../../services/localAdapter';
import type { ServiceStatus, UserAccount } from '../../types/app';
import { HonestyNotice } from '../common/BrandLogo';

interface SettingsSafetyViewProps {
  account: UserAccount;
  onAccountChange: (account: UserAccount) => void;
  onLoggedOut: () => void;
  onAccountDeleted: () => void;
}

export const SettingsSafetyView: React.FC<SettingsSafetyViewProps> = ({
  account,
  onAccountChange,
  onLoggedOut,
  onAccountDeleted,
}) => {
  const isFirebase = account.authProvider === 'firebase';
  const [blockedIds, setBlockedIds] = useState<string[]>(() =>
    isFirebase ? [] : localSafetyService.getBlockedIds(),
  );
  const [reports] = useState(() => (isFirebase ? [] : localSafetyService.getReports()));
  const [simulateOffline, setSimulateOffline] = useState(() =>
    serviceDiagnostics.isNetworkSimulationEnabled(),
  );
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebase) return;
    let active = true;
    fetchFirebaseBlockedIds(account.id)
      .then((ids) => {
        if (active) setBlockedIds(ids);
      })
      .catch(() => {
        // Ignore silent fetch error in settings view
      });
    return () => {
      active = false;
    };
  }, [isFirebase, account.id]);

  const capabilities: ServiceStatus[] = isFirebase
    ? [
        {
          key: 'auth',
          label: 'Authentification & vérification',
          mode: 'firebase',
          summary:
            'Connecté via Firebase Authentication (Google avec e-mail vérifié). Session synchronisée en temps réel.',
          targetIntegration: 'Firebase Auth',
        },
        {
          key: 'database',
          label: 'Profils, préférences & correspondances',
          mode: 'firebase',
          summary:
            'Enregistrés dans Cloud Firestore avec règles de sécurité dédiées (données privées isolées des profils publics).',
          targetIntegration: 'Cloud Firestore',
        },
        {
          key: 'storage',
          label: 'Médias de profil & messagerie',
          mode: 'firebase',
          summary:
            'Photos compressées et extraits audio/vidéo transmis de façon sécurisée entre correspondances mutuelles.',
          targetIntegration: 'Cloud Firestore / Storage',
        },
        {
          key: 'messaging',
          label: 'Messagerie en temps réel',
          mode: 'firebase',
          summary:
            'Échanges en direct via écouteurs Firestore (texte, vocaux, photos, vidéos et localisation approximative).',
          targetIntegration: 'Cloud Firestore Listeners',
        },
        {
          key: 'notifications',
          label: 'Localisation & notifications',
          mode: 'browser',
          summary:
            'Utilise les permissions natives du navigateur uniquement après consentement explicite.',
          targetIntegration: 'Geolocation API / Push API',
        },
      ]
    : serviceDiagnostics.getCapabilities();

  const togglePrivacyField = async (
    key: 'pauseDiscovery' | 'showGenderOnProfile' | 'showApproximateDistance',
    val: boolean,
  ) => {
    if (isFirebase) {
      const updated: UserAccount = {
        ...account,
        privacy: { ...account.privacy, [key]: val },
      };
      try {
        await syncFirebasePrivateUser(updated);
        await syncFirebasePublicProfile(updated);
        onAccountChange(updated);
        setStatusMsg('Réglage de confidentialité synchronisé.');
      } catch {
        setStatusMsg('Impossible de synchroniser le réglage pour le moment.');
      }
      return;
    }

    const res = await localProfileService.updatePrivacy({ [key]: val });
    if (res.ok && res.data) {
      onAccountChange(res.data);
      setStatusMsg('Réglage de confidentialité mis à jour.');
    }
  };

  const handleUnblock = async (id: string) => {
    if (isFirebase) {
      await unblockFirebaseProfile(account.id, id);
      setBlockedIds((prev) => prev.filter((item) => item !== id));
      return;
    }
    await localSafetyService.unblockProfile(id);
    setBlockedIds(localSafetyService.getBlockedIds());
  };

  const handleRevokeLocation = async () => {
    if (isFirebase) {
      const nextPerm = {
        locationGranted: false,
        locationSkipped: true,
        notificationsGranted: account.permissions.notificationsGranted,
        notificationsSkipped: account.permissions.notificationsSkipped,
      };
      const updated: UserAccount = { ...account, permissions: nextPerm };
      await syncFirebasePrivateUser(updated);
      onAccountChange(updated);
      setStatusMsg('Autorisation de localisation révoquée dans Entre Nous.');
      return;
    }

    const res = await localProfileService.updatePermissions({
      locationGranted: false,
      locationSkipped: true,
      locationLabel: undefined,
    });
    if (res.ok && res.data) {
      onAccountChange(res.data);
      setStatusMsg('Autorisation de localisation révoquée dans Entre Nous.');
    }
  };

  const handleRequestLocation = () => {
    if (!('geolocation' in navigator)) {
      setStatusMsg('Géolocalisation non disponible sur ce navigateur.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async () => {
        if (isFirebase) {
          const updated: UserAccount = {
            ...account,
            permissions: {
              ...account.permissions,
              locationGranted: true,
              locationSkipped: false,
            },
          };
          await syncFirebasePrivateUser(updated);
          onAccountChange(updated);
          setStatusMsg('Localisation approximative autorisée.');
          return;
        }
        const res = await localProfileService.updatePermissions({
          locationGranted: true,
          locationSkipped: false,
        });
        if (res.ok && res.data) {
          onAccountChange(res.data);
          setStatusMsg('Localisation approximative autorisée.');
        }
      },
      () => setStatusMsg('Autorisation refusée par le navigateur.'),
    );
  };

  const handleToggleNotif = async () => {
    if (account.permissions.notificationsGranted) {
      if (isFirebase) {
        const updated: UserAccount = {
          ...account,
          permissions: {
            ...account.permissions,
            notificationsGranted: false,
            notificationsSkipped: true,
          },
        };
        await syncFirebasePrivateUser(updated);
        onAccountChange(updated);
        return;
      }
      const res = await localProfileService.updatePermissions({
        notificationsGranted: false,
        notificationsSkipped: true,
      });
      if (res.ok && res.data) onAccountChange(res.data);
      return;
    }
    if ('Notification' in window) {
      const p = await Notification.requestPermission();
      const granted = p === 'granted';
      if (isFirebase) {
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
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    if (isFirebase) {
      await logoutFirebase();
    } else {
      await localAuthService.logout();
    }
    setBusy(false);
    onLoggedOut();
  };

  const handleDeleteAccount = async () => {
    setBusy(true);
    if (isFirebase) {
      await deleteFirebaseAccountData(account.id);
    } else {
      await localAuthService.deleteAccount();
    }
    setBusy(false);
    onAccountDeleted();
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {statusMsg && (
        <div
          role="status"
          className="rounded-2xl border border-[#EADFD9] bg-white px-4 py-3 text-sm font-medium text-[#4A1C33]"
        >
          {statusMsg}
        </div>
      )}

      {/* Confidentialité */}
      <section className="bg-white rounded-3xl border border-[#EADFD9] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Lock className="w-5 h-5 text-[#E86452]" />
          <h2 className="font-display text-xl font-semibold text-[#26141F]">
            Confidentialité & visibilité
          </h2>
        </div>

        <div className="divide-y divide-[#EADFD9]">
          <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#26141F]">Mettre mon profil en pause</p>
              <p className="text-xs text-[#6E5361]">
                Masque temporairement votre profil dans Découverte sans perdre vos correspondances.
              </p>
            </div>
            <input
              type="checkbox"
              checked={account.privacy.pauseDiscovery}
              onChange={(e) => togglePrivacyField('pauseDiscovery', e.target.checked)}
              className="w-5 h-5 accent-[#E86452] shrink-0"
            />
          </label>

          <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#26141F]">Afficher mon genre</p>
              <p className="text-xs text-[#6E5361]">
                Décochez pour ne pas afficher votre identité de genre sur votre profil.
              </p>
            </div>
            <input
              type="checkbox"
              checked={account.privacy.showGenderOnProfile}
              onChange={(e) => togglePrivacyField('showGenderOnProfile', e.target.checked)}
              className="w-5 h-5 accent-[#E86452] shrink-0"
            />
          </label>

          <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#26141F]">
                Afficher la distance approximative
              </p>
              <p className="text-xs text-[#6E5361]">
                Seule votre ville est montrée si vous désactivez l’estimation kilométrique.
              </p>
            </div>
            <input
              type="checkbox"
              checked={account.privacy.showApproximateDistance}
              onChange={(e) => togglePrivacyField('showApproximateDistance', e.target.checked)}
              className="w-5 h-5 accent-[#E86452] shrink-0"
            />
          </label>
        </div>

        <div className="rounded-2xl bg-[#FDF8F5] border border-[#EADFD9] p-4 text-xs text-[#6E5361] space-y-1">
          <p className="font-semibold text-[#26141F]">Données jamais partagées publiquement</p>
          <p>
            Identifiant privé ({account.contactValue}) · Date de naissance complète (
            {account.profile.birthdate || 'non renseignée'}) · Coordonnées GPS exactes.
          </p>
        </div>
      </section>

      {/* Autorisations */}
      <section className="bg-white rounded-3xl border border-[#EADFD9] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#4A1C33]" />
          <h2 className="font-display text-xl font-semibold text-[#26141F]">
            Autorisations sensibles
          </h2>
        </div>

        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#FDF8F5] border border-[#EADFD9]">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[#E86452] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#26141F]">
                  Localisation :{' '}
                  {account.permissions.locationGranted ? 'Accordée' : 'Non accordée'}
                </p>
                <p className="text-xs text-[#6E5361]">
                  Utilisée uniquement pour estimer la distance en km.
                </p>
              </div>
            </div>
            {account.permissions.locationGranted ? (
              <button
                type="button"
                onClick={handleRevokeLocation}
                className="min-h-[40px] px-4 rounded-xl border border-[#EADFD9] bg-white text-xs font-semibold text-[#4A1C33]"
              >
                Révoquer
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRequestLocation}
                className="min-h-[40px] px-4 rounded-xl bg-[#4A1C33] text-white text-xs font-semibold"
              >
                Autoriser
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#FDF8F5] border border-[#EADFD9]">
            <div className="flex items-start gap-3">
              <Bell className="w-5 h-5 text-[#E86452] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#26141F]">
                  Notifications :{' '}
                  {account.permissions.notificationsGranted ? 'Activées' : 'Désactivées'}
                </p>
                <p className="text-xs text-[#6E5361]">
                  Alertes de nouveaux messages et correspondances.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleNotif}
              className="min-h-[40px] px-4 rounded-xl border border-[#EADFD9] bg-white text-xs font-semibold text-[#4A1C33]"
            >
              {account.permissions.notificationsGranted ? 'Désactiver' : 'Activer'}
            </button>
          </div>
        </div>
      </section>

      {/* Sécurité : profils bloqués & signalements */}
      <section className="bg-white rounded-3xl border border-[#EADFD9] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldBan className="w-5 h-5 text-[#4A1C33]" />
          <h2 className="font-display text-xl font-semibold text-[#26141F]">
            Profils bloqués & signalements
          </h2>
        </div>

        {blockedIds.length === 0 ? (
          <p className="text-sm text-[#6E5361]">Aucun profil bloqué actuellement.</p>
        ) : (
          <div className="space-y-2">
            {blockedIds.map((id) => {
              const prof = DISCOVERY_PROFILES.find((p) => p.id === id);
              return (
                <div
                  key={id}
                  className="flex items-center justify-between p-3 rounded-2xl bg-[#FDF8F5] border border-[#EADFD9]"
                >
                  <span className="text-sm font-semibold text-[#26141F]">
                    {prof ? `${prof.firstName}, ${prof.age}` : id}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleUnblock(id)}
                    className="min-h-[38px] px-3 rounded-xl bg-white border border-[#EADFD9] text-xs font-semibold text-[#4A1C33]"
                  >
                    Débloquer
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {reports.length > 0 && (
          <div className="pt-2 border-t border-[#EADFD9] space-y-1.5">
            <p className="text-xs font-semibold text-[#6E5361]">
              Signalements enregistrés localement ({reports.length})
            </p>
            {reports.map((rep) => (
              <p key={rep.id} className="text-xs text-[#4A1C33]">
                {rep.targetName} — {rep.reason}
              </p>
            ))}
          </div>
        )}
      </section>

      {/* Transparence sur les services disponibles & architecture évolutive */}
      <section className="bg-white rounded-3xl border border-[#EADFD9] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ServerCog className="w-5 h-5 text-[#E86452]" />
          <h2 className="font-display text-xl font-semibold text-[#26141F]">
            Services disponibles & architecture prête à connecter
          </h2>
        </div>

        <HonestyNotice title="Transparence technique">
          Cette application repose sur des interfaces de services découplées (`IAuthService`,
          `IProfileService`, `IMediaStorageService`, `IDiscoveryService`, `IMessagingService`).
          Voici l’état réel de chaque brique aujourd’hui :
        </HonestyNotice>

        <div className="divide-y divide-[#EADFD9]">
          {capabilities.map((cap) => (
            <div key={cap.key} className="py-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#26141F]">{cap.label}</span>
                <span className="text-xs font-semibold text-[#4A1C33]">
                  {cap.mode === 'firebase'
                    ? 'Firebase actif'
                    : cap.mode === 'local'
                      ? 'Mode local actif'
                      : cap.mode === 'browser'
                        ? 'API navigateur'
                        : 'Non connecté'}
                </span>
              </div>
              <p className="text-xs text-[#6E5361] leading-relaxed">{cap.summary}</p>
              <p className="text-[11px] text-[#6E5361]">
                Connecteur cible : <span className="font-medium">{cap.targetIntegration}</span>
              </p>
            </div>
          ))}
        </div>

        <label className="pt-3 border-t border-[#EADFD9] flex items-center justify-between gap-4 cursor-pointer">
          <div className="flex items-start gap-2.5">
            <WifiOff className="w-4 h-4 text-[#C93B2B] mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-[#26141F]">
                Tester l’état « erreur de connexion »
              </p>
              <p className="text-xs text-[#6E5361]">
                Permet de vérifier les écrans d’erreur réseau dans Découverte et Messages.
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={simulateOffline}
            onChange={(e) => {
              serviceDiagnostics.setNetworkSimulationEnabled(e.target.checked);
              setSimulateOffline(e.target.checked);
            }}
            className="w-5 h-5 accent-[#C93B2B] shrink-0"
          />
        </label>
      </section>

      {/* Compte : Déconnexion & Suppression */}
      <section className="bg-white rounded-3xl border border-[#EADFD9] p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#26141F]">Gestion du compte</h2>
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleLogout}
            className="flex-1 min-h-[48px] px-5 rounded-2xl border border-[#EADFD9] bg-[#FDF8F5] hover:bg-[#F7EFEA] text-sm font-semibold text-[#4A1C33] inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Se déconnecter</span>
          </button>

          <button
            type="button"
            onClick={() => setDeleteConfirmOpen(true)}
            className="flex-1 min-h-[48px] px-5 rounded-2xl border border-[#C93B2B]/30 bg-[#FDECE9] hover:bg-[#FBD8D2] text-sm font-semibold text-[#9E2619] inline-flex items-center justify-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            <span>Supprimer mon compte</span>
          </button>
        </div>
      </section>

      {/* Delete confirmation dialog */}
      {deleteConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#26141F]/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="w-full max-w-md bg-[#FDF8F5] rounded-3xl border border-[#EADFD9] p-6 space-y-5 shadow-xl">
            <div className="space-y-2">
              <h3
                id="delete-account-title"
                className="font-display text-xl font-semibold text-[#26141F]"
              >
                Supprimer définitivement votre compte ?
              </h3>
              <p className="text-sm text-[#6E5361] leading-relaxed">
                Toutes vos informations, photos, préférences, correspondances et messages enregistrés
                sur cet appareil seront effacés immédiatement.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(false)}
                className="flex-1 min-h-[48px] rounded-2xl border border-[#EADFD9] bg-white text-sm font-semibold text-[#4A1C33]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteAccount}
                className="flex-1 min-h-[48px] rounded-2xl bg-[#C93B2B] text-white text-sm font-semibold hover:bg-[#A82E20]"
              >
                Oui, supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
