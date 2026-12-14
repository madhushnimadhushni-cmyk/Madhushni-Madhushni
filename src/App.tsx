import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, User } from 'firebase/auth';
import { Home, Inbox, LogIn, LogOut, MailCheck, Plus, RefreshCw, ShieldAlert, User as UserIcon, Users, Wrench } from 'lucide-react';
import { auth } from './lib/firebase';
import {
  DEFAULT_PLATFORM_CONFIG,
  ensureUserProfile,
  observePlatformConfig,
  observeUserProfile,
  publishVideoPost,
  purchaseCoinsInFirestore,
  updateUserLanguage,
} from './services/firestoreService';
import { WALLET_UPDATED_EVENT } from './services/monetizationService';
import {
  clearLocalSessionUser,
  getLocalSessionUser,
  getOrCreateGuestCreatorProfile,
  isLocalPreviewUid,
  LOCAL_AUTH_UPDATED_EVENT,
  signInWithLocalFallback,
} from './services/localAuthService';
import {
  LanguageCode,
  MainTab,
  MusicTrack,
  PendingVideoPublishPayload,
  PlatformConfig,
  UserProfile,
  VideoPost,
} from './types';
import { BackgroundUploadJob, clampUploadProgress } from './utils/uploadQueueHelpers';
import { runBackgroundVideoPublish } from './services/backgroundUploadService';
import { STARTER_VISUALS } from './services/firestoreService';
import { TRANSLATIONS } from './i18n/translations';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal } from './components/AuthModal';
import { GuestActionType, requiresAuthenticatedUser } from './utils/feedHelpers';
import {
  createBackPressCoordinator,
  dispatchTopBackHandler,
  ensureBackHistoryGuard,
  getActiveBackHandlerCount,
  subscribeBackLayerChanges,
  syncHistorySentinel,
} from './utils/backNavigation';
import { requestPersistentStorage } from './services/indexedDbService';
import {
  claimGuestVideosForUser,
  getDeletedVideoIds,
  hydrateLocalPublishedVideos,
  LOCAL_VIDEOS_UPDATED_EVENT,
} from './services/localVideoService';
import { useResolvedMediaUrl } from './hooks/useResolvedMediaUrl';
import { VideoFeedScreen } from './components/VideoFeedScreen';
import { DiscoverScreen } from './components/DiscoverScreen';
import { CreateVideoScreen } from './components/CreateVideoScreen';
import { InboxScreen } from './components/InboxScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { FriendsScreen } from './components/FriendsScreen';
import { LiveStreamScreen } from './components/LiveStreamScreen';
import { SideMenuDrawer } from './components/SideMenuDrawer';
import { SettingsPrivacyScreen } from './components/SettingsPrivacyScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { RechargeModal } from './components/RechargeModal';
import { WithdrawModal } from './components/WithdrawModal';
import { CreatorStudioModal, CreatorStudioTab } from './components/CreatorStudioModal';
import { OwnerAdminModal } from './components/OwnerAdminModal';
import { SearchScreen } from './components/SearchScreen';
import { initThemeOnBoot } from './services/preferencesService';
import { recordMissionActivity } from './services/creatorRewardsService';
import { YouTubeEditPreset } from './services/youtubeSearchService';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [unverifiedFirebaseUser, setUnverifiedFirebaseUser] = useState<User | null>(null);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [language, setLanguage] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem('sltiktok_lang');
    return saved === 'si' ? 'si' : 'en';
  });

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [discoverTag, setDiscoverTag] = useState<string | null>(null);
  const [chatTargetUser, setChatTargetUser] = useState<UserProfile | null>(null);
  const [liveState, setLiveState] = useState<{ roomId: string; isHost: boolean } | null>(null);
  const [sideMenuOpen, setSideMenuOpen] = useState(false);
  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [creatorStudioOpen, setCreatorStudioOpen] = useState(false);
  const [creatorStudioInitialTab, setCreatorStudioInitialTab] =
    useState<CreatorStudioTab>('rewards');
  const [ownerAdminOpen, setOwnerAdminOpen] = useState(
    () => window.location.pathname === '/owner-vault'
  );
  const [searchPageOpen, setSearchPageOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [createPreset, setCreatePreset] = useState<{
    mode: 'camera' | 'upload' | 'templates';
    templateId: string | null;
    sound?: MusicTrack | null;
    editMedia?: YouTubeEditPreset | null;
  }>({ mode: 'camera', templateId: null, sound: null, editMedia: null });
  const [recentlyPublishedPosts, setRecentlyPublishedPosts] = useState<VideoPost[]>([]);
  const [backgroundUpload, setBackgroundUpload] = useState<BackgroundUploadJob | null>(null);
  const lastUploadPayloadRef = useRef<PendingVideoPublishPayload | null>(null);
  const ownedUploadPreviewRef = useRef<string | null>(null);
  const [authModalState, setAuthModalState] = useState<{
    open: boolean;
    mode: 'signin' | 'signup';
    reason: string | null;
    pendingTab: MainTab | null;
  }>({ open: false, mode: 'signin', reason: null, pendingTab: null });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const maintenanceTapRef = useRef<{ count: number; lastTap: number }>({ count: 0, lastTap: 0 });
  const verifyingPaymentRef = useRef<string | null>(null);
  const navBackStackRef = useRef<
    Array<{ tab: MainTab; selectedVideoId: string | null; searchQuery?: string }>
  >([]);
  const backCoordinatorRef = useRef(createBackPressCoordinator(2400));
  const languageRef = useRef<LanguageCode>(language);
  languageRef.current = language;
  const appStateRef = useRef({
    activeTab: 'home' as MainTab,
    selectedVideoId: null as string | null,
    authModalOpen: false,
    ownerAdminOpen: false,
    creatorStudioOpen: false,
    withdrawOpen: false,
    rechargeOpen: false,
    sideMenuOpen: false,
    liveOpen: false,
    searchPageOpen: false,
  });
  const resolvedSidebarAvatar = useResolvedMediaUrl(currentUser?.avatarUrl);

  const t = TRANSLATIONS[language];

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const pushNavSnapshot = (
    tab = activeTab,
    vidId = selectedVideoId,
    searchQuery?: string
  ) => {
    const stack = navBackStackRef.current;
    const top = stack[stack.length - 1];
    if (
      !top ||
      top.tab !== tab ||
      top.selectedVideoId !== vidId ||
      top.searchQuery !== searchQuery
    ) {
      stack.push({ tab, selectedVideoId: vidId, searchQuery });
      if (stack.length > 25) stack.shift();
    }
    ensureBackHistoryGuard(true);
  };

  const computeHasActiveLayer = () => {
    const s = appStateRef.current;
    return (
      getActiveBackHandlerCount() > 0 ||
      s.authModalOpen ||
      s.ownerAdminOpen ||
      s.creatorStudioOpen ||
      s.withdrawOpen ||
      s.rechargeOpen ||
      s.sideMenuOpen ||
      s.liveOpen ||
      s.searchPageOpen ||
      s.activeTab !== 'home' ||
      s.selectedVideoId !== null ||
      navBackStackRef.current.length > 0
    );
  };

  appStateRef.current = {
    activeTab,
    selectedVideoId,
    authModalOpen: authModalState.open,
    ownerAdminOpen,
    creatorStudioOpen,
    withdrawOpen,
    rechargeOpen,
    sideMenuOpen,
    liveOpen: Boolean(liveState),
    searchPageOpen,
  };

  useEffect(() => {
    syncHistorySentinel(computeHasActiveLayer());
  }, [
    activeTab,
    selectedVideoId,
    authModalState.open,
    ownerAdminOpen,
    creatorStudioOpen,
    withdrawOpen,
    rechargeOpen,
    sideMenuOpen,
    liveState,
    searchPageOpen,
  ]);

  const openAuthModal = (reason?: string, pendingTab: MainTab | null = null) => {
    setAuthModalState({
      open: true,
      mode: 'signin',
      reason: reason || null,
      pendingTab,
    });
  };

  const handleSelectNavTab = (tabId: MainTab) => {
    const gatedTabAction: Partial<Record<MainTab, GuestActionType>> = {
      inbox: 'inbox',
      profile: 'profile',
      settings: 'profile',
    };
    const mappedAction = gatedTabAction[tabId];
    if (mappedAction && requiresAuthenticatedUser(Boolean(currentUser), mappedAction)) {
      const reasons: Record<string, string> = {
        inbox: 'Sign in to view your notifications and messages',
        profile: 'Sign in to view your profile and saved videos',
        settings: 'Sign in to manage settings and privacy',
      };
      openAuthModal(reasons[tabId] || 'Sign in to continue', tabId);
      return;
    }
    if (tabId !== activeTab || (tabId === 'home' && selectedVideoId !== null)) {
      pushNavSnapshot(activeTab, selectedVideoId);
    }
    if (tabId === 'home') setSelectedVideoId(null);
    if (tabId === 'friends') setDiscoverTag(null);
    if (tabId === 'create') {
      setCreatePreset({ mode: 'camera', templateId: null, sound: null, editMedia: null });
    }
    setActiveTab(tabId);
  };

  const handleAuthSuccess = (profile: UserProfile) => {
    claimGuestVideosForUser(profile.uid);
    setCurrentUser(profile);
    const targetTab = authModalState.pendingTab;
    setAuthModalState({ open: false, mode: 'signin', reason: null, pendingTab: null });
    if (targetTab) {
      pushNavSnapshot(activeTab, selectedVideoId);
      if (targetTab === 'create') {
        setCreatePreset({ mode: 'camera', templateId: null, sound: null });
      }
      setActiveTab(targetTab);
    }
  };

  useEffect(() => {
    initThemeOnBoot();
    void requestPersistentStorage();
    void hydrateLocalPublishedVideos();
    ensureBackHistoryGuard(false);

    const unsubConfig = observePlatformConfig(setPlatformConfig);
    const unsubLayers = subscribeBackLayerChanges(() => {
      syncHistorySentinel(computeHasActiveLayer());
    });

    const syncDeletedLocalPosts = () => {
      const deleted = getDeletedVideoIds();
      if (deleted.size === 0) return;
      setRecentlyPublishedPosts((prev) => prev.filter((p) => !deleted.has(p.id)));
    };
    window.addEventListener(LOCAL_VIDEOS_UPDATED_EVENT, syncDeletedLocalPosts);

    const tryStepBack = (): boolean => {
      if (dispatchTopBackHandler()) {
        return true;
      }

      const s = appStateRef.current;
      if (s.authModalOpen) {
        setAuthModalState((prev) => ({ ...prev, open: false, pendingTab: null }));
        return true;
      }
      if (s.ownerAdminOpen) {
        setOwnerAdminOpen(false);
        return true;
      }
      if (s.creatorStudioOpen) {
        setCreatorStudioOpen(false);
        return true;
      }
      if (s.withdrawOpen) {
        setWithdrawOpen(false);
        return true;
      }
      if (s.rechargeOpen) {
        setRechargeOpen(false);
        return true;
      }
      if (s.sideMenuOpen) {
        setSideMenuOpen(false);
        return true;
      }
      if (s.liveOpen) {
        setLiveState(null);
        return true;
      }
      if (s.searchPageOpen) {
        setSearchPageOpen(false);
        return true;
      }

      const prevSnap = navBackStackRef.current.pop();
      if (prevSnap) {
        setSelectedVideoId(prevSnap.selectedVideoId);
        setActiveTab(prevSnap.tab);
        if (prevSnap.searchQuery) {
          setSearchInitialQuery(prevSnap.searchQuery);
          setSearchPageOpen(true);
        }
        return true;
      }

      if (s.activeTab !== 'home' || s.selectedVideoId !== null) {
        setSelectedVideoId(null);
        setActiveTab('home');
        return true;
      }

      return false;
    };

    const handlePopState = () => {
      if (window.location.pathname === '/owner-vault') {
        setOwnerAdminOpen(true);
        return;
      }

      const outcome = backCoordinatorRef.current.handlePress({ tryStepBack });
      if (outcome === 'handled') {
        window.setTimeout(() => {
          if (computeHasActiveLayer()) {
            ensureBackHistoryGuard(false);
          }
        }, 0);
        return;
      }

      if (outcome === 'confirm_exit') {
        ensureBackHistoryGuard(true);
        showToast(
          languageRef.current === 'si'
            ? 'App එකෙන් පිටවීමට නැවත Back ඔබන්න'
            : 'Press Back again to exit SL TIKTOK'
        );
      }
    };
    window.addEventListener('popstate', handlePopState);

    // Native Capacitor hardware Back button listener (prevents exiting APK in one press)
    const capApp = (
      window as unknown as {
        Capacitor?: {
          Plugins?: {
            App?: {
              addListener?: (
                event: string,
                cb: () => void
              ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
              exitApp?: () => Promise<void> | void;
            };
          };
        };
      }
    ).Capacitor?.Plugins?.App;

    let capBackHandle: { remove: () => Promise<void> | void } | null = null;
    if (capApp?.addListener) {
      const maybePromise = capApp.addListener('backButton', () => {
        const outcome = backCoordinatorRef.current.handlePress({ tryStepBack });
        if (outcome === 'confirm_exit') {
          showToast(
            languageRef.current === 'si'
              ? 'App එකෙන් පිටවීමට නැවත Back ඔබන්න'
              : 'Press Back again to exit SL TIKTOK'
          );
        } else if (outcome === 'exit') {
          void capApp.exitApp?.();
        }
      });
      if (maybePromise && typeof (maybePromise as Promise<{ remove: () => Promise<void> }>).then === 'function') {
        void (maybePromise as Promise<{ remove: () => Promise<void> }>).then((h) => {
          capBackHandle = h;
        });
      } else if (maybePromise && typeof (maybePromise as { remove: () => void }).remove === 'function') {
        capBackHandle = maybePromise as { remove: () => void };
      }
    }

    const syncLocalSession = () => {
      if (!auth.currentUser) {
        const local = getLocalSessionUser();
        if (local?.profile?.uid) {
          claimGuestVideosForUser(local.profile.uid);
        }
        setCurrentUser(local ? local.profile : null);
      }
    };
    window.addEventListener(LOCAL_AUTH_UPDATED_EVENT, syncLocalSession);

    let unsubProfile: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (!fbUser) {
        setUnverifiedFirebaseUser(null);
        const local = getLocalSessionUser();
        if (local?.profile?.uid) {
          claimGuestVideosForUser(local.profile.uid);
        }
        setCurrentUser(local ? local.profile : null);
        setAuthReady(true);
        return;
      }
      if (!fbUser.emailVerified) {
        const local = getLocalSessionUser();
        if (local && local.email === (fbUser.email || '').trim().toLowerCase()) {
          setUnverifiedFirebaseUser(null);
          claimGuestVideosForUser(local.profile.uid);
          setCurrentUser(local.profile);
          setAuthReady(true);
          return;
        }
        setUnverifiedFirebaseUser(fbUser);
        setCurrentUser(null);
        setAuthReady(true);
        return;
      }
      setUnverifiedFirebaseUser(null);
      try {
        const profile = await ensureUserProfile(fbUser, language);
        claimGuestVideosForUser(profile.uid);
        setCurrentUser(profile);
        unsubProfile = observeUserProfile(fbUser.uid, (liveProfile) => {
          if (liveProfile) {
            setCurrentUser(liveProfile);
          }
        });
      } finally {
        setAuthReady(true);
      }
    });

    return () => {
      unsubConfig();
      unsubLayers();
      window.removeEventListener(LOCAL_VIDEOS_UPDATED_EVENT, syncDeletedLocalPosts);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener(LOCAL_AUTH_UPDATED_EVENT, syncLocalSession);
      if (capBackHandle) {
        try {
          void capBackHandle.remove();
        } catch {
          // Ignore listener removal error
        }
      }
      if (unsubProfile) unsubProfile();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const params = new URLSearchParams(window.location.search);
    const paymentState = params.get('payment');
    if (!paymentState) return;

    if (paymentState === 'stripe_cancelled' || paymentState === 'paypal_cancelled') {
      window.history.replaceState(null, '', window.location.pathname || '/');
      showToast('Checkout was cancelled.');
      return;
    }

    if (!currentUser) return;
    const lockKey = `${paymentState}_${params.get('session_id') || params.get('token') || params.get('order') || ''}`;
    if (verifyingPaymentRef.current === lockKey) return;
    verifyingPaymentRef.current = lockKey;

    (async () => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => '') : '';
        if (idToken) headers.Authorization = `Bearer ${idToken}`;

        let pendingOrderId = params.get('order') || '';
        let pendingPaypalOrderId = params.get('token') || '';
        try {
          const rawPending = sessionStorage.getItem('sl_pending_checkout');
          if (rawPending) {
            const parsed = JSON.parse(rawPending) as {
              orderId?: string;
              paypalOrderId?: string;
            };
            if (!pendingOrderId && parsed.orderId) pendingOrderId = parsed.orderId;
            if (!pendingPaypalOrderId && parsed.paypalOrderId) {
              pendingPaypalOrderId = parsed.paypalOrderId;
            }
          }
        } catch {
          // Ignore sessionStorage error
        }

        let endpoint = '';
        let payload: Record<string, string> = {};
        if (paymentState === 'stripe_success') {
          const sessionId = params.get('session_id') || '';
          if (!sessionId) throw new Error('Missing Stripe checkout session reference.');
          endpoint = '/api/payments/stripe/verify-session';
          payload = { uid: currentUser.uid, sessionId, orderId: pendingOrderId };
        } else if (paymentState === 'paypal_success') {
          if (!pendingPaypalOrderId) throw new Error('Missing PayPal order token.');
          endpoint = '/api/payments/paypal/capture';
          payload = {
            uid: currentUser.uid,
            paypalOrderId: pendingPaypalOrderId,
            orderId: pendingOrderId,
          };
        } else {
          return;
        }

        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          order?: {
            orderId: string;
            coins: number;
            amountUsd: number;
            amountLkr: number;
            gateway: string;
            verifiedByGateway: boolean;
            fulfillmentSignature?: string;
          };
        };

        if (!res.ok || !data.ok || !data.order?.fulfillmentSignature) {
          throw new Error(data.error || 'Unable to verify payment settlement.');
        }

        await purchaseCoinsInFirestore({
          uid: currentUser.uid,
          coins: data.order.coins,
          priceLkr: data.order.amountLkr,
          priceUsd: data.order.amountUsd,
          gateway: data.order.gateway,
          platformFeePct: platformConfig.platformFeePct,
          payhereOrderId: data.order.orderId,
          verifiedByGateway: Boolean(data.order.verifiedByGateway),
          fulfillmentSignature: data.order.fulfillmentSignature,
        });
        window.dispatchEvent(new CustomEvent(WALLET_UPDATED_EVENT));
        try {
          sessionStorage.removeItem('sl_pending_checkout');
        } catch {
          // Ignore
        }
        window.history.replaceState(null, '', window.location.pathname || '/');
        showToast(
          `Verified! Credited ${data.order.coins} Coins (LKR ${data.order.amountLkr.toLocaleString()}) via ${data.order.gateway}.`
        );
      } catch (err) {
        window.history.replaceState(null, '', window.location.pathname || '/');
        showToast(err instanceof Error ? err.message : 'Payment verification failed.');
      }
    })();
  }, [authReady, currentUser?.uid, platformConfig.platformFeePct]);

  const handleChangeLanguage = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    localStorage.setItem('sltiktok_lang', nextLang);
    if (currentUser && auth.currentUser?.email && !isLocalPreviewUid(currentUser.uid)) {
      updateUserLanguage(currentUser.uid, auth.currentUser.email, nextLang).catch(() => {});
    }
  };

  const handleSignOut = async () => {
    clearLocalSessionUser();
    await signOut(auth).catch(() => {});
    setUnverifiedFirebaseUser(null);
    setCurrentUser(null);
    setActiveTab('home');
  };

  const handleTryTemplate = (post: VideoPost) => {
    pushNavSnapshot(activeTab, selectedVideoId);
    setCreatePreset({
      mode: 'templates',
      templateId: post.templateId || null,
      sound: null,
    });
    setActiveTab('create');
  };

  const closeOwnerAdmin = () => {
    setOwnerAdminOpen(false);
    if (window.location.pathname === '/owner-vault') {
      window.history.replaceState(null, '', '/');
    }
  };

  const revokeOwnedUploadPreview = () => {
    if (ownedUploadPreviewRef.current) {
      URL.revokeObjectURL(ownedUploadPreviewRef.current);
      ownedUploadPreviewRef.current = null;
    }
  };

  const handleDismissBackgroundUpload = () => {
    revokeOwnedUploadPreview();
    setBackgroundUpload(null);
  };

  const handleStartBackgroundPublish = (payload: PendingVideoPublishPayload) => {
    if (backgroundUpload?.status === 'uploading') {
      showToast(
        language === 'si'
          ? 'දැනටමත් වීඩියෝවක් උඩුගත වෙමින් පවතී...'
          : 'A video is already uploading in the background...'
      );
      return;
    }

    lastUploadPayloadRef.current = payload;
    revokeOwnedUploadPreview();

    let previewThumb: string | null =
      payload.coverThumbnailUrl || payload.tiktokResolvedThumb || null;
    if (!previewThumb && payload.selectedBlob) {
      const objUrl = URL.createObjectURL(payload.selectedBlob);
      ownedUploadPreviewRef.current = objUrl;
      previewThumb = objUrl;
    } else if (!previewThumb) {
      previewThumb = payload.creator.coverUrl || STARTER_VISUALS.colombo;
    }

    const jobId = `up_${Date.now()}`;
    setBackgroundUpload({
      id: jobId,
      status: 'uploading',
      progress: 8,
      previewUrl: previewThumb,
      isImage: payload.selectedIsImage,
      caption: payload.caption,
    });

    // Immediately navigate user to Home screen while upload proceeds in top-left corner
    navBackStackRef.current = [];
    setSelectedVideoId(null);
    setActiveTab('home');

    (async () => {
      try {
        const createdPost = await runBackgroundVideoPublish(payload, (pct) => {
          setBackgroundUpload((curr) =>
            curr && curr.id === jobId
              ? { ...curr, progress: clampUploadProgress(pct) }
              : curr
          );
        });

        setBackgroundUpload((curr) =>
          curr && curr.id === jobId ? { ...curr, status: 'completed', progress: 100 } : curr
        );

        await new Promise((resolve) => window.setTimeout(resolve, 350));

        recordMissionActivity(payload.creator.uid, 'publish_video', 1);
        setRecentlyPublishedPosts((prev) => [
          createdPost,
          ...prev.filter((p) => p.id !== createdPost.id),
        ]);
        navBackStackRef.current = [];
        setSelectedVideoId(createdPost.id);
        setActiveTab('home');
        revokeOwnedUploadPreview();
        setBackgroundUpload((curr) => (curr && curr.id === jobId ? null : curr));
        showToast(language === 'si' ? 'වීඩියෝව මුල් පිටුවේ පළ කරන ලදී!' : 'Posted to Home feed!');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        setBackgroundUpload((curr) =>
          curr && curr.id === jobId ? { ...curr, status: 'error', errorMessage: msg } : curr
        );
        showToast(msg);
      }
    })();
  };

  const handleRetryBackgroundUpload = () => {
    const prevPayload = lastUploadPayloadRef.current;
    if (!prevPayload) {
      handleDismissBackgroundUpload();
      return;
    }
    setBackgroundUpload(null);
    window.setTimeout(() => {
      handleStartBackgroundPublish(prevPayload);
    }, 0);
  };

  const handleMaintenanceVersionTap = () => {
    const now = Date.now();
    if (now - maintenanceTapRef.current.lastTap > 3000) {
      maintenanceTapRef.current = { count: 1, lastTap: now };
    } else {
      maintenanceTapRef.current = { count: maintenanceTapRef.current.count + 1, lastTap: now };
    }
    if (maintenanceTapRef.current.count >= 5) {
      maintenanceTapRef.current = { count: 0, lastTap: 0 };
      setOwnerAdminOpen(true);
    }
  };

  const handleCheckEmailVerified = async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) return;
    setCheckingVerify(true);
    try {
      await fbUser.reload();
      await fbUser.getIdToken(true);
      const refreshed = auth.currentUser;
      if (refreshed && refreshed.emailVerified) {
        setUnverifiedFirebaseUser(null);
        const profile = await ensureUserProfile(refreshed, language);
        setCurrentUser(profile);
        showToast('Email verified! Welcome to SL TIKTOK.');
      } else {
        showToast('Email not verified yet. Check your inbox and click the verification link.');
      }
    } catch {
      showToast('Unable to check verification status right now.');
    } finally {
      setCheckingVerify(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#FE2C55] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (unverifiedFirebaseUser && !currentUser) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md w-full bg-[#141418] border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#20D5EC]/15 border border-[#20D5EC]/30 flex items-center justify-center">
              <MailCheck className="w-7 h-7 text-[#20D5EC]" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-xl font-bold text-white">Verify Your Email</h1>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                We sent a verification link to{' '}
                <span className="text-white font-semibold">{unverifiedFirebaseUser.email}</span>.
                Click the link in your email, then press Continue below.
              </p>
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleCheckEmailVerified}
                disabled={checkingVerify}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#FE2C55] hover:bg-[#E51937] disabled:opacity-60 text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${checkingVerify ? 'animate-spin' : ''}`} />
                <span>{checkingVerify ? 'Checking...' : "I've Verified — Continue"}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await sendEmailVerification(unverifiedFirebaseUser);
                    showToast('Verification email resent!');
                  } catch {
                    showToast('Please wait a moment before resending.');
                  }
                }}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-black hover:bg-[#1C1C21] border border-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                Resend Verification Link
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    const profile = signInWithLocalFallback({
                      email: unverifiedFirebaseUser.email || 'creator@sltiktok.lk',
                      password: '',
                      displayName: unverifiedFirebaseUser.displayName || undefined,
                    });
                    setUnverifiedFirebaseUser(null);
                    setCurrentUser(profile);
                    showToast('Signed in with preview local persistence.');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Unable to activate preview mode.');
                  }
                }}
                className="w-full min-h-[42px] py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-xs font-bold text-amber-300 cursor-pointer"
              >
                Continue in Preview Mode
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full min-h-[42px] py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#A1A1AA] hover:text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out / Switch Account</span>
              </button>
            </div>
          </div>
        </div>
        {ownerAdminOpen && (
          <OwnerAdminModal
            currentUser={null}
            onClose={closeOwnerAdmin}
            onNotify={showToast}
          />
        )}
      </ErrorBoundary>
    );
  }

  if (currentUser?.isSuspended) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-sm w-full bg-[#121216] border border-white/10 rounded-3xl p-6 space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FE2C55]/15 border border-[#FE2C55]/30 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7 text-[#FE2C55]" />
            </div>
            <h1 className="font-display text-xl font-bold text-white">Account Suspended</h1>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              Your account (@{currentUser.username}) has been suspended by platform moderation for
              violating community guidelines.
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Log out
            </button>
          </div>
        </div>
        {ownerAdminOpen && (
          <OwnerAdminModal
            currentUser={currentUser}
            onClose={closeOwnerAdmin}
            onNotify={showToast}
          />
        )}
      </ErrorBoundary>
    );
  }

  if (platformConfig.maintenanceMode && currentUser?.role !== 'owner') {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-sm w-full bg-[#121216] border border-white/10 rounded-3xl p-6 space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
              <Wrench className="w-7 h-7 text-amber-400" />
            </div>
            <h1 className="font-display text-xl font-bold text-white">Scheduled Maintenance</h1>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              SL TIKTOK is temporarily undergoing system upgrades. Please check back shortly.
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Switch Account
            </button>
            <button
              type="button"
              onClick={handleMaintenanceVersionTap}
              className="text-[11px] text-[#71717A] select-none cursor-default"
            >
              SL TIKTOK · v2.5.0
            </button>
          </div>
        </div>
        {ownerAdminOpen && (
          <OwnerAdminModal
            currentUser={currentUser}
            onClose={closeOwnerAdmin}
            onNotify={showToast}
          />
        )}
      </ErrorBoundary>
    );
  }

  const navItems: { id: MainTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: t.navHome, icon: <Home className="w-5 h-5" /> },
    { id: 'friends', label: t.navFriends, icon: <Users className="w-5 h-5" /> },
    { id: 'create', label: t.navCreate, icon: <Plus className="w-5 h-5" /> },
    { id: 'inbox', label: t.navInbox, icon: <Inbox className="w-5 h-5" /> },
    { id: 'profile', label: t.navProfile, icon: <UserIcon className="w-5 h-5" /> },
  ];

  return (
    <ErrorBoundary>
      <div className="h-screen w-screen bg-black text-white flex flex-col md:flex-row overflow-hidden">
        {/* Desktop Navigation Rail */}
        <aside className="theme-surface hidden md:flex w-60 shrink-0 bg-black border-r border-white/10 flex-col justify-between p-5">
          <div className="space-y-8">
            <button
              type="button"
              onClick={() => {
                setSelectedVideoId(null);
                setActiveTab('home');
              }}
              className="flex items-center gap-2.5 font-display text-xl font-extrabold tracking-tight text-white text-left cursor-pointer whitespace-nowrap"
            >
              <img
                src="/pwa-192x192.png?v=3"
                alt="SL TIKTOK"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover border border-white/10 shrink-0"
              />
              <span>{t.brand}</span>
            </button>

            <nav className="space-y-1.5">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                const isCreate = item.id === 'create';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNavTab(item.id)}
                    className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                      isCreate
                        ? 'bg-[#FE2C55] hover:bg-[#E51937] text-white mt-3 mb-3'
                        : isActive
                        ? 'bg-[#121212] text-white border border-white/10'
                        : 'text-[#A1A1AA] hover:text-white hover:bg-[#121212]/60'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-4">
            <PWAInstallButton language={language} />
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#121212] rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => handleChangeLanguage('en')}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  language === 'en' ? 'bg-[#FE2C55] text-white' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => handleChangeLanguage('si')}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  language === 'si' ? 'bg-[#FE2C55] text-white' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                සිංහල
              </button>
            </div>

            {currentUser ? (
              <button
                type="button"
                onClick={() => handleSelectNavTab('profile')}
                className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[#121212] transition-colors cursor-pointer text-left"
              >
                <img
                  src={resolvedSidebarAvatar || currentUser.avatarUrl}
                  alt={currentUser.username}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover bg-[#1E1E24] shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">{currentUser.displayName}</p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">@{currentUser.username}</p>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('Log in or create an account', 'profile')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FE2C55] hover:bg-[#E51937] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Log in</span>
              </button>
            )}
          </div>
        </aside>

        {/* Main Active Screen */}
        <main className="flex-1 h-full overflow-hidden relative">
          {activeTab === 'home' && (
            <VideoFeedScreen
              currentUser={currentUser}
              language={language}
              injectedPosts={recentlyPublishedPosts}
              uploadJob={backgroundUpload}
              onRetryUpload={handleRetryBackgroundUpload}
              onDismissUpload={handleDismissBackgroundUpload}
              onNotify={showToast}
              onNavigateCreate={() => {
                pushNavSnapshot(activeTab, selectedVideoId);
                setCreatePreset({ mode: 'camera', templateId: null, sound: null });
                setActiveTab('create');
              }}
              onOpenSearch={() => {
                setSearchInitialQuery('');
                setSearchPageOpen(true);
              }}
              onSearchSubmit={(q) => {
                setSearchInitialQuery(q);
                setSearchPageOpen(true);
              }}
              onTryTemplate={handleTryTemplate}
              onUseSound={(track) => {
                pushNavSnapshot(activeTab, selectedVideoId);
                setCreatePreset({ mode: 'camera', templateId: null, sound: track });
                setActiveTab('create');
              }}
              onRequireAuth={(reason) => openAuthModal(reason)}
              initialVideoId={selectedVideoId}
            />
          )}

          {activeTab === 'friends' && (
            <FriendsScreen
              currentUser={currentUser}
              language={language}
              onNotify={showToast}
              onOpenSearch={() => {
                setSearchInitialQuery('');
                setSearchPageOpen(true);
              }}
              onStartChat={(user) => {
                if (!currentUser) {
                  openAuthModal('Sign in to message creators', 'inbox');
                  return;
                }
                pushNavSnapshot(activeTab, selectedVideoId);
                setChatTargetUser(user);
                setActiveTab('inbox');
              }}
              onRequireAuth={(reason) => openAuthModal(reason)}
            />
          )}

          {activeTab === 'discover' && (
            <DiscoverScreen
              currentUser={currentUser}
              language={language}
              initialTag={discoverTag}
              onJoinLive={(roomId, isHost) => {
                if (!currentUser) {
                  openAuthModal('Sign in to join LIVE rooms');
                  return;
                }
                setLiveState({ roomId, isHost });
              }}
              onStartChat={(user) => {
                if (!currentUser) {
                  openAuthModal('Sign in to message creators', 'inbox');
                  return;
                }
                pushNavSnapshot(activeTab, selectedVideoId);
                setChatTargetUser(user);
                setActiveTab('inbox');
              }}
              onOpenReel={(videoId) => {
                pushNavSnapshot(activeTab, selectedVideoId);
                setSelectedVideoId(videoId);
                setActiveTab('home');
              }}
              onSearchOriginalTikTok={(q) => {
                pushNavSnapshot(activeTab, selectedVideoId);
                setSearchInitialQuery(q);
                setSearchPageOpen(true);
              }}
              onRequireAuth={(reason) => openAuthModal(reason)}
              onNotify={showToast}
            />
          )}

          {activeTab === 'create' && (
            <CreateVideoScreen
              currentUser={currentUser || getOrCreateGuestCreatorProfile()}
              language={language}
              initialMode={createPreset.mode}
              initialTemplateId={createPreset.templateId}
              initialSound={createPreset.sound || null}
              initialEditMedia={createPreset.editMedia || null}
              onStartBackgroundPublish={handleStartBackgroundPublish}
              onPublished={(vis, createdPost) => {
                setRecentlyPublishedPosts((prev) => [
                  createdPost,
                  ...prev.filter((p) => p.id !== createdPost.id),
                ]);
                navBackStackRef.current = [];
                setSelectedVideoId(createdPost.id);
                setActiveTab(vis === 'PRIVATE' && currentUser ? 'profile' : 'home');
              }}
              onBack={() => {
                const prevSnap = navBackStackRef.current.pop();
                if (prevSnap) {
                  setSelectedVideoId(prevSnap.selectedVideoId);
                  setActiveTab(prevSnap.tab);
                } else {
                  setActiveTab('home');
                }
              }}
              onNotify={showToast}
            />
          )}

          {activeTab === 'inbox' && currentUser && (
            <InboxScreen
              currentUser={currentUser}
              language={language}
              initialChatUser={chatTargetUser}
              onOpenReel={(videoId) => {
                pushNavSnapshot(activeTab, selectedVideoId);
                setSelectedVideoId(videoId);
                setActiveTab('home');
              }}
              onNotify={showToast}
            />
          )}

          {activeTab === 'profile' && currentUser && (
            <ProfileScreen
              currentUser={currentUser}
              language={language}
              onProfileUpdated={setCurrentUser}
              onOpenSideMenu={() => setSideMenuOpen(true)}
              onOpenCreatorStudio={() => setCreatorStudioOpen(true)}
              onOpenReel={(videoId) => {
                pushNavSnapshot(activeTab, selectedVideoId);
                setSelectedVideoId(videoId);
                setActiveTab('home');
              }}
              onNavigateUpload={() => {
                pushNavSnapshot(activeTab, selectedVideoId);
                setCreatePreset({ mode: 'camera', templateId: null, sound: null });
                setActiveTab('create');
              }}
              onNavigateFriends={() => {
                pushNavSnapshot(activeTab, selectedVideoId);
                setDiscoverTag(null);
                setActiveTab('friends');
              }}
              onNavigateInbox={() => {
                pushNavSnapshot(activeTab, selectedVideoId);
                setActiveTab('inbox');
              }}
              onNotify={showToast}
            />
          )}

          {activeTab === 'settings' && currentUser && (
            <SettingsPrivacyScreen
              currentUser={currentUser}
              language={language}
              onChangeLanguage={handleChangeLanguage}
              onProfileUpdated={setCurrentUser}
              onOpenOwnerAdmin={() => setOwnerAdminOpen(true)}
              onSignOut={handleSignOut}
              onBack={() => {
                const prevSnap = navBackStackRef.current.pop();
                if (prevSnap) {
                  setSelectedVideoId(prevSnap.selectedVideoId);
                  setActiveTab(prevSnap.tab);
                } else {
                  setSelectedVideoId(null);
                  setActiveTab('home');
                }
              }}
              onNotify={showToast}
            />
          )}
        </main>

        {/* Mobile Bottom Tab Bar (5 items: Home, Friends, +, Inbox, Profile) */}
        {activeTab !== 'create' && activeTab !== 'settings' && !liveState && (
          <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-black/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center px-2">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              const isCreate = item.id === 'create';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNavTab(item.id)}
                  aria-label={item.label}
                  className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                >
                  {isCreate ? (
                    <span className="relative flex items-center justify-center w-11 h-8 rounded-lg bg-white text-black shadow-[2px_0_0_#FE2C55,-2px_0_0_#20D5EC]">
                      <Plus className="w-5 h-5 stroke-[2.75]" />
                    </span>
                  ) : (
                    <>
                      <span className={isActive ? 'text-white' : 'text-[#A1A1AA]'}>{item.icon}</span>
                      <span
                        className={`text-[10px] font-medium truncate max-w-full ${
                          isActive ? 'text-white font-semibold' : 'text-[#A1A1AA]'
                        }`}
                      >
                        {item.label}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Side Navigation Drawer */}
        {currentUser && (
          <SideMenuDrawer
            open={sideMenuOpen}
            currentUser={currentUser}
            language={language}
            onClose={() => setSideMenuOpen(false)}
            onChangeLanguage={handleChangeLanguage}
            onOpenRecharge={() => setRechargeOpen(true)}
            onOpenWithdraw={() => setWithdrawOpen(true)}
            onNavigateCreatorStudio={(tab) => {
              setCreatorStudioInitialTab(tab || 'rewards');
              setCreatorStudioOpen(true);
            }}
            onNavigateSettings={() => {
              pushNavSnapshot(activeTab, selectedVideoId);
              setActiveTab('settings');
            }}
            onNotify={showToast}
          />
        )}

        {rechargeOpen && currentUser && (
          <RechargeModal
            currentUser={currentUser}
            onClose={() => setRechargeOpen(false)}
            onNotify={showToast}
          />
        )}

        {withdrawOpen && currentUser && (
          <WithdrawModal
            currentUser={currentUser}
            onClose={() => setWithdrawOpen(false)}
            onNotify={showToast}
          />
        )}

        {creatorStudioOpen && currentUser && (
          <CreatorStudioModal
            currentUser={currentUser}
            initialTab={creatorStudioInitialTab}
            onClose={() => {
              setCreatorStudioOpen(false);
              setCreatorStudioInitialTab('rewards');
            }}
            onNotify={showToast}
          />
        )}

        {ownerAdminOpen && (
          <OwnerAdminModal
            currentUser={currentUser}
            onClose={closeOwnerAdmin}
            onNotify={showToast}
          />
        )}

        {/* Live Stream Fullscreen Overlay */}
        {liveState && currentUser && (
          <LiveStreamScreen
            roomId={liveState.roomId}
            isHost={liveState.isHost}
            currentUser={currentUser}
            language={language}
            onOpenRecharge={() => setRechargeOpen(true)}
            onNotify={showToast}
            onExit={() => setLiveState(null)}
          />
        )}

        {/* Full-Screen TikTok-Style Search Page */}
        {searchPageOpen && (
          <SearchScreen
            currentUser={currentUser}
            initialQuery={searchInitialQuery}
            onClose={() => setSearchPageOpen(false)}
            onOpenReel={(videoId, fromQuery) => {
              pushNavSnapshot(activeTab, selectedVideoId, fromQuery);
              setSelectedVideoId(videoId);
              setActiveTab('home');
            }}
            onOpenExternalVideo={(extPost, fromQuery) => {
              pushNavSnapshot(activeTab, selectedVideoId, fromQuery);
              setRecentlyPublishedPosts((prev) => [
                extPost,
                ...prev.filter((p) => p.id !== extPost.id),
              ]);
              setSelectedVideoId(extPost.id);
              setActiveTab('home');
            }}
            onPostYouTubeVideo={async (ytPost, fromQuery) => {
              const creator = currentUser || getOrCreateGuestCreatorProfile();
              const savedPost = await publishVideoPost(creator, {
                videoUrl: ytPost.videoUrl,
                thumbnailUrl: ytPost.thumbnailUrl,
                caption: ytPost.caption,
                visibility: 'PUBLIC',
                soundTitle: ytPost.soundTitle,
                soundUrl: ytPost.soundUrl,
                soundCoverUrl: ytPost.soundCoverUrl,
                durationMs: ytPost.durationMs,
              }).catch(() => ytPost);
              if (currentUser?.uid) {
                recordMissionActivity(currentUser.uid, 'publish_video', 1);
              }
              pushNavSnapshot(activeTab, selectedVideoId, fromQuery);
              setRecentlyPublishedPosts((prev) => [
                savedPost,
                ...prev.filter((p) => p.id !== savedPost.id),
              ]);
              setSelectedVideoId(savedPost.id);
              setActiveTab('home');
              showToast('YouTube clip posted to Home feed!');
            }}
            onEditYouTubeMedia={(preset, fromQuery) => {
              pushNavSnapshot(activeTab, selectedVideoId, fromQuery);
              setCreatePreset({
                mode: 'camera',
                templateId: null,
                sound: null,
                editMedia: preset,
              });
              setActiveTab('create');
            }}
            onUseSound={(track) => {
              pushNavSnapshot(activeTab, selectedVideoId);
              setCreatePreset({ mode: 'camera', templateId: null, sound: track, editMedia: null });
              setActiveTab('create');
            }}
            onJoinLive={(roomId, isHost) => {
              if (!currentUser) {
                openAuthModal('Sign in to watch LIVE streams');
                return;
              }
              setLiveState({ roomId, isHost });
            }}
            onStartChat={(user, fromQuery) => {
              if (!currentUser) {
                openAuthModal('Sign in to send messages', 'inbox');
                return;
              }
              pushNavSnapshot(activeTab, selectedVideoId, fromQuery);
              setChatTargetUser(user);
              setActiveTab('inbox');
            }}
            onRequireAuth={(reason) => openAuthModal(reason)}
            onNotify={showToast}
          />
        )}

        <AuthModal
          open={authModalState.open}
          initialMode={authModalState.mode}
          reason={authModalState.reason}
          language={language}
          onClose={() =>
            setAuthModalState((prev) => ({ ...prev, open: false, pendingTab: null }))
          }
          onAuthenticated={handleAuthSuccess}
          onNotify={showToast}
        />

        {/* Non-blocking Toast */}
        {toastMsg && (
          <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 bg-[#121212] border border-white/15 text-white text-xs font-semibold rounded-xl shadow-lg">
            {toastMsg}
          </div>
        )}
        <OfflineIndicator />
      </div>
    </ErrorBoundary>
  );
}
