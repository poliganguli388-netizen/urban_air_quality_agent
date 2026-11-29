import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, googleAuthProvider } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import {
  deleteUserSubdoc,
  pinCityDoc,
  saveAdvisoryDoc,
  syncUserDocsAndSql,
  updateAlertPrefsDoc,
  updateProfilePrefsDoc,
} from '../lib/workspaceFirestore';
import type {
  AirQualitySnapshot,
  AlertThresholdLevel,
  AuraAdvisoryResponse,
  DemographicProfile,
} from '../types/airQuality';
import { isValidDemographicProfile } from '../utils/validation';

export interface SavedCityDoc {
  id: string;
  uid: string;
  name: string;
  region?: string;
  country?: string;
  latitude: number;
  longitude: number;
  lastAqi?: number;
  lastCategory?: string;
}

export interface SavedAdvisoryDoc {
  id: string;
  uid: string;
  locationName: string;
  usAqi?: number;
  category: string;
  dominantPollutant: string;
  demographic: DemographicProfile;
  activity?: string;
  markdown: string;
}

export interface SavedAlertPrefs {
  alertsEnabled: boolean;
  alertThreshold: AlertThresholdLevel;
}

export interface SavedProfilePrefs {
  preferredDemographic: DemographicProfile;
  customPrompt?: string;
}

interface AuthContextValue {
  user: User | null;
  isAuthReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  savedCities: SavedCityDoc[];
  savedAdvisories: SavedAdvisoryDoc[];
  savedAlertPrefs: SavedAlertPrefs | null;
  savedProfilePrefs: SavedProfilePrefs | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  pinCityToFirestore: (snapshot: AirQualitySnapshot) => Promise<void>;
  removeSavedCity: (docId: string) => Promise<void>;
  saveAdvisoryToFirestore: (
    snapshot: AirQualitySnapshot,
    advisory: AuraAdvisoryResponse,
    demographic: DemographicProfile,
    activity: string
  ) => Promise<void>;
  removeSavedAdvisory: (docId: string) => Promise<void>;
  syncProfilePreferences: (demographic: DemographicProfile, customPrompt?: string) => Promise<void>;
  syncAlertPreferences: (
    alertsEnabled: boolean,
    alertThreshold: AlertThresholdLevel
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [savedCities, setSavedCities] = useState<SavedCityDoc[]>([]);
  const [savedAdvisories, setSavedAdvisories] = useState<SavedAdvisoryDoc[]>([]);
  const [savedAlertPrefs, setSavedAlertPrefs] = useState<SavedAlertPrefs | null>(null);
  const [savedProfilePrefs, setSavedProfilePrefs] = useState<SavedProfilePrefs | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setIsAuthReady(true);
      if (nextUser) {
        try {
          const prefs = await syncUserDocsAndSql(nextUser);
          setSavedAlertPrefs(prefs.alertPrefs);
          setSavedProfilePrefs(prefs.profilePrefs);
        } catch (err) {
          console.error('User profile bootstrap failed:', err);
        }
      } else {
        setSavedCities([]);
        setSavedAdvisories([]);
        setSavedAlertPrefs(null);
        setSavedProfilePrefs(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!isAuthReady || !user) return;

    const citiesPath = `users/${user.uid}/savedLocations`;
    const citiesQuery = query(
      collection(db, 'users', user.uid, 'savedLocations'),
      where('uid', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubCities = onSnapshot(
      citiesQuery,
      (snap) => {
        setSavedCities(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              uid: String(data.uid),
              name: String(data.name),
              region: data.region ? String(data.region) : undefined,
              country: data.country ? String(data.country) : undefined,
              latitude: Number(data.latitude),
              longitude: Number(data.longitude),
              lastAqi: typeof data.lastAqi === 'number' ? data.lastAqi : undefined,
              lastCategory: data.lastCategory ? String(data.lastCategory) : undefined,
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, citiesPath);
      }
    );

    const advPath = `users/${user.uid}/advisories`;
    const advQuery = query(
      collection(db, 'users', user.uid, 'advisories'),
      where('uid', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubAdvisories = onSnapshot(
      advQuery,
      (snap) => {
        setSavedAdvisories(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              uid: String(data.uid),
              locationName: String(data.locationName),
              usAqi: typeof data.usAqi === 'number' ? data.usAqi : undefined,
              category: String(data.category),
              dominantPollutant: String(data.dominantPollutant),
              demographic: isValidDemographicProfile(data.demographic)
                ? data.demographic
                : 'general',
              activity: data.activity ? String(data.activity) : undefined,
              markdown: String(data.markdown),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, advPath);
      }
    );

    return () => {
      unsubCities();
      unsubAdvisories();
    };
  }, [isAuthReady, user]);

  const signInWithGoogle = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const pinCityToFirestore = useCallback(
    async (snapshot: AirQualitySnapshot) => {
      if (!user) return;
      await pinCityDoc(user.uid, snapshot);
    },
    [user]
  );

  const removeSavedCity = useCallback(
    async (docId: string) => {
      if (!user) return;
      await deleteUserSubdoc(user.uid, 'savedLocations', docId);
    },
    [user]
  );

  const saveAdvisoryToFirestore = useCallback(
    async (
      snapshot: AirQualitySnapshot,
      advisory: AuraAdvisoryResponse,
      demographic: DemographicProfile,
      activity: string
    ) => {
      if (!user) return;
      await saveAdvisoryDoc(user.uid, snapshot, advisory, demographic, activity);
    },
    [user]
  );

  const removeSavedAdvisory = useCallback(
    async (docId: string) => {
      if (!user) return;
      await deleteUserSubdoc(user.uid, 'advisories', docId);
    },
    [user]
  );

  const syncProfilePreferences = useCallback(
    async (demographic: DemographicProfile, customPrompt?: string) => {
      if (!user) return;
      await updateProfilePrefsDoc(user.uid, demographic, customPrompt);
    },
    [user]
  );

  const syncAlertPreferences = useCallback(
    async (alertsEnabled: boolean, alertThreshold: AlertThresholdLevel) => {
      setSavedAlertPrefs({ alertsEnabled, alertThreshold });
      if (!user) return;
      await updateAlertPrefsDoc(user.uid, alertsEnabled, alertThreshold);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthReady,
        isSigningIn,
        authError,
        savedCities,
        savedAdvisories,
        savedAlertPrefs,
        savedProfilePrefs,
        signInWithGoogle,
        signOutUser,
        getIdToken,
        pinCityToFirestore,
        removeSavedCity,
        saveAdvisoryToFirestore,
        removeSavedAdvisory,
        syncProfilePreferences,
        syncAlertPreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
