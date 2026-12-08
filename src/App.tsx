import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Compass,
  Loader2,
  LogOut,
  MessageCircle,
  Settings,
  User,
} from 'lucide-react';
import { BrandLogo, ErrorAlert } from './components/common/BrandLogo';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { DiscoverView } from './components/discover/DiscoverView';
import { MatchesMessagesView } from './components/messages/MatchesMessagesView';
import { OnboardingFlow } from './components/onboarding/OnboardingFlow';
import { ProfileEditorView } from './components/profile/ProfileEditorView';
import { SettingsSafetyView } from './components/settings/SettingsSafetyView';
import {
  loadOrInitializeFirebaseAccount,
  logoutFirebase,
} from './services/firebaseAdapter';
import { auth, testFirestoreConnection } from './services/firebaseClient';
import { localAuthService, localMessagingService } from './services/localAdapter';
import type { MainTab, OnboardingStep, UserAccount } from './types/app';

function AppShell() {
  const [initializing, setInitializing] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [activeTab, setActiveTab] = useState<MainTab>('discover');
  const [profileSection, setProfileSection] = useState<'profile' | 'preferences'>('profile');
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [unreadMatchesCount, setUnreadMatchesCount] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    if (account?.authProvider === 'firebase') {
      return;
    }
    const res = await localMessagingService.getMatches();
    if (res.ok && res.data) {
      const total = res.data.reduce((acc, m) => acc + (m.unreadCount || 0), 0);
      setUnreadMatchesCount(total);
    }
  }, [account?.authProvider]);

  const bootSession = useCallback(async () => {
    setInitializing(true);
    setInitError(null);

    await testFirestoreConnection();

    const fbUser = auth.currentUser;
    if (fbUser && fbUser.emailVerified) {
      try {
        const fbAcc = await loadOrInitializeFirebaseAccount(
          fbUser.uid,
          fbUser.email,
          fbUser.displayName,
        );
        setAccount(fbAcc);
        setInitializing(false);
        return;
      } catch (err) {
        setInitializing(false);
        setInitError(
          err instanceof Error
            ? err.message
            : 'Impossible de charger votre profil Firebase.',
        );
        return;
      }
    }

    const res = await localAuthService.getCurrentSession();
    setInitializing(false);
    if (!res.ok) {
      setInitError(res.error ?? 'Impossible de charger la session.');
      return;
    }
    setAccount(res.data ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    testFirestoreConnection();

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (fbUser && fbUser.emailVerified) {
        try {
          const fbAcc = await loadOrInitializeFirebaseAccount(
            fbUser.uid,
            fbUser.email,
            fbUser.displayName,
          );
          if (!active) return;
          setAccount(fbAcc);
          setInitError(null);
          setInitializing(false);
        } catch (err) {
          if (!active) return;
          setInitializing(false);
          setInitError(
            err instanceof Error
              ? err.message
              : 'Impossible de charger votre compte connecté.',
          );
        }
        return;
      }

      const res = await localAuthService.getCurrentSession();
      if (!active) return;
      if (!res.ok) {
        setInitError(res.error ?? 'Impossible de charger la session.');
        setInitializing(false);
        return;
      }
      setAccount(res.data ?? null);
      setInitializing(false);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (account && account.authProvider !== 'firebase') {
      refreshUnreadCount();
    } else {
      setUnreadMatchesCount(0);
    }
  }, [account, refreshUnreadCount]);

  if (initializing) {
    return (
      <div className="min-h-screen bg-[#FDF8F5] flex flex-col items-center justify-center gap-4 p-6">
        <BrandLogo size="lg" />
        <div className="flex items-center gap-2 text-sm text-[#6E5361]">
          <Loader2 className="w-4 h-4 animate-spin text-[#E86452]" />
          <span>Chargement d’Entre Nous…</span>
        </div>
      </div>
    );
  }

  if (initError) {
    return (
      <div className="min-h-screen bg-[#FDF8F5] flex items-center justify-center p-6">
        <div className="max-w-md w-full space-y-5">
          <BrandLogo size="md" />
          <ErrorAlert message={initError} onRetry={bootSession} />
        </div>
      </div>
    );
  }

  if (!account || !account.onboardingCompleted) {
    let initialStep: OnboardingStep = 'welcome';
    if (account && !account.onboardingCompleted) {
      if (!account.isVerified) initialStep = 'verification';
      else if (!account.profile.birthdate) initialStep = 'birthdate';
      else if (!account.profile.firstName) initialStep = 'profile';
      else initialStep = 'permissions';
    }

    return (
      <OnboardingFlow
        initialStep={initialStep}
        account={account}
        onAccountChange={setAccount}
        onFinishOnboarding={(completedAccount) => {
          setAccount(completedAccount);
          setActiveTab('discover');
          refreshUnreadCount();
        }}
      />
    );
  }

  const handleQuickLogout = async () => {
    if (account.authProvider === 'firebase') {
      await logoutFirebase();
    } else {
      await localAuthService.logout();
    }
    setAccount(null);
    setSelectedMatchId(null);
  };

  const navItems: {
    id: MainTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'discover', label: 'Découverte', icon: Compass },
    { id: 'matches', label: 'Messages', icon: MessageCircle },
    { id: 'profile', label: 'Profil', icon: User },
    { id: 'settings', label: 'Réglages', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#FDF8F5] text-[#26141F] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FDF8F5]/95 backdrop-blur-md border-b border-[#EADFD9]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className="text-left whitespace-nowrap shrink-0"
          >
            <BrandLogo size="sm" />
          </button>

          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'profile') setProfileSection('profile');
                    setActiveTab(item.id);
                  }}
                  className={`py-2 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'border-[#E86452] text-[#26141F] font-semibold'
                      : 'border-transparent text-[#6E5361] hover:text-[#26141F]'
                  }`}
                >
                  {item.label}
                  {item.id === 'matches' && unreadMatchesCount > 0 && (
                    <span className="ml-1.5 text-xs font-semibold text-[#E86452] tabular-nums">
                      ({unreadMatchesCount})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleQuickLogout}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#EADFD9] bg-white hover:bg-[#F7EFEA] text-xs font-semibold text-[#4A1C33] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Déconnexion</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10">
        {activeTab === 'discover' && (
          <DiscoverView
            account={account}
            onAccountChange={setAccount}
            onOpenProfileEditor={() => {
              setProfileSection('profile');
              setActiveTab('profile');
            }}
            onOpenPreferences={() => {
              setProfileSection('preferences');
              setActiveTab('profile');
            }}
            onOpenMatchChat={(matchId) => {
              setSelectedMatchId(matchId);
              setActiveTab('matches');
            }}
            onMatchesUpdated={refreshUnreadCount}
          />
        )}

        {activeTab === 'matches' && (
          <MatchesMessagesView
            account={account}
            selectedMatchId={selectedMatchId}
            onSelectMatch={setSelectedMatchId}
            onGoToDiscover={() => setActiveTab('discover')}
            onMatchesUpdated={refreshUnreadCount}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileEditorView
            key={profileSection}
            account={account}
            initialSection={profileSection}
            onAccountChange={setAccount}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsSafetyView
            account={account}
            onAccountChange={setAccount}
            onLoggedOut={() => {
              setAccount(null);
              setSelectedMatchId(null);
            }}
            onAccountDeleted={() => {
              setAccount(null);
              setSelectedMatchId(null);
            }}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FDF8F5]/95 backdrop-blur-md border-t border-[#EADFD9]"
      >
        <div className="grid grid-cols-4 items-center h-16 pb-safe">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'profile') setProfileSection('profile');
                  setActiveTab(item.id);
                }}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#E86452]' : 'text-[#6E5361]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                  {item.label}
                  {item.id === 'matches' && unreadMatchesCount > 0
                    ? ` (${unreadMatchesCount})`
                    : ''}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
