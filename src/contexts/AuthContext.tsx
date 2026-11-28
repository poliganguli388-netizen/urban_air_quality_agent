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
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleAuthProvider } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type {
  AirQualitySnapshot,
  AlertThresholdLevel,
  AuraAdvisoryResponse,
  DemographicProfile,
} from '../types/airQuality';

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

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100) || `item_${Date.now()}`;
}

function isValidDemographicValue(val: unknown): val is DemographicProfile {
  return (
    val === 'general' ||
    val === 'children' ||
    val === 'seniors' ||
    val === 'asthma' ||
    val === 'athlete'
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [savedCities, setSavedCities] = useState<SavedCityDoc[]>([]);
  const [savedAdvisories, setSavedAdvisories] = useState<SavedAdvisoryDoc[]>([]);
  const [savedAlertPrefs, setSavedAlertPrefs] = useState<SavedAlertPrefs | null>(null);
  const [savedProfilePrefs, setSavedProfilePrefs] = useState<SavedProfilePrefs | null>(null);

  const ensureUserDocsAndSqlSync = useCallback(async (firebaseUser: User) => {
    try {
      const token = await firebaseUser.getIdToken();
      await fetch('/api/auth/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          displayName: firebaseUser.displayName ?? null,
        }),
      });
    } catch (err) {
      console.error('SQL profile sync error:', err);
    }

    const userDocPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);
    try {
      const existingSnap = await getDoc(userRef);
      if (!existingSnap.exists()) {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          preferredDemographic: 'general',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSavedAlertPrefs(null);
        setSavedProfilePrefs(null);
      } else {
        const data = existingSnap.data();
        if (
          typeof data.alertsEnabled === 'boolean' &&
          (data.alertThreshold === 'below-good' || data.alertThreshold === 'below-moderate')
        ) {
          setSavedAlertPrefs({
            alertsEnabled: data.alertsEnabled,
            alertThreshold: data.alertThreshold,
          });
        }
        if (isValidDemographicValue(data.preferredDemographic)) {
          setSavedProfilePrefs({
            preferredDemographic: data.preferredDemographic,
            ...(typeof data.customPrompt === 'string' && data.customPrompt.trim().length > 0
              ? { customPrompt: data.customPrompt }
              : {}),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userDocPath);
    }

    if (firebaseUser.email) {
      const privatePath = `users/${firebaseUser.uid}/private/info`;
      const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
      try {
        const privSnap = await getDoc(privateRef);
        if (!privSnap.exists()) {
          await setDoc(privateRef, {
            uid: firebaseUser.uid,
            email: firebaseUser.email.slice(0, 320),
            ...(firebaseUser.displayName ? { displayName: firebaseUser.displayName.slice(0, 120) } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, privatePath);
      }
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setIsAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserDocsAndSqlSync(nextUser);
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
  }, [ensureUserDocsAndSqlSync]);

  // Real-time Firestore subscriptions gated strictly on isAuthReady + authenticated user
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
        const rows: SavedCityDoc[] = snap.docs.map((d) => {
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
        });
        setSavedCities(rows);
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
        const rows: SavedAdvisoryDoc[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid),
            locationName: String(data.locationName),
            usAqi: typeof data.usAqi === 'number' ? data.usAqi : undefined,
            category: String(data.category),
            dominantPollutant: String(data.dominantPollutant),
            demographic: data.demographic as DemographicProfile,
            activity: data.activity ? String(data.activity) : undefined,
            markdown: String(data.markdown),
          };
        });
        setSavedAdvisories(rows);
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
      const docId = sanitizeId(
        `${snapshot.location.name}_${snapshot.location.latitude.toFixed(2)}_${snapshot.location.longitude.toFixed(2)}`
      );
      const path = `users/${user.uid}/savedLocations/${docId}`;
      try {
        const ref = doc(db, 'users', user.uid, 'savedLocations', docId);
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          await updateDoc(ref, {
            ...(snapshot.usAqi !== null ? { lastAqi: Math.round(snapshot.usAqi) } : {}),
            lastCategory: snapshot.category.slice(0, 60),
          });
        } else {
          await setDoc(ref, {
            uid: user.uid,
            name: snapshot.location.name.slice(0, 120),
            ...(snapshot.location.region ? { region: snapshot.location.region.slice(0, 120) } : {}),
            ...(snapshot.location.country ? { country: snapshot.location.country.slice(0, 80) } : {}),
            latitude: snapshot.location.latitude,
            longitude: snapshot.location.longitude,
            ...(snapshot.usAqi !== null ? { lastAqi: Math.round(snapshot.usAqi) } : {}),
            lastCategory: snapshot.category.slice(0, 60),
            createdAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [user]
  );

  const removeSavedCity = useCallback(
    async (docId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/savedLocations/${docId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'savedLocations', docId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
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
      const docId = sanitizeId(`adv_${Date.now()}`);
      const path = `users/${user.uid}/advisories/${docId}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'advisories', docId), {
          uid: user.uid,
          locationName: snapshot.location.name.slice(0, 120),
          ...(snapshot.usAqi !== null ? { usAqi: Math.round(snapshot.usAqi) } : {}),
          category: snapshot.category.slice(0, 60),
          dominantPollutant: snapshot.dominantPollutant.symbol.slice(0, 40),
          demographic,
          ...(activity.trim() ? { activity: activity.trim().slice(0, 200) } : {}),
          markdown: advisory.markdown.slice(0, 8000),
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const removeSavedAdvisory = useCallback(
    async (docId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/advisories/${docId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'advisories', docId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const syncProfilePreferences = useCallback(
    async (demographic: DemographicProfile, customPrompt?: string) => {
      if (!user) return;
      const path = `users/${user.uid}`;
      try {
        const ref = doc(db, 'users', user.uid);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            uid: user.uid,
            preferredDemographic: demographic,
            ...(customPrompt !== undefined ? { customPrompt: customPrompt.slice(0, 12000) } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            preferredDemographic: demographic,
            ...(customPrompt !== undefined ? { customPrompt: customPrompt.slice(0, 12000) } : {}),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const syncAlertPreferences = useCallback(
    async (alertsEnabled: boolean, alertThreshold: AlertThresholdLevel) => {
      setSavedAlertPrefs({ alertsEnabled, alertThreshold });
      if (!user) return;
      const path = `users/${user.uid}`;
      try {
        const ref = doc(db, 'users', user.uid);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            uid: user.uid,
            preferredDemographic: 'general',
            alertsEnabled,
            alertThreshold,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            alertsEnabled,
            alertThreshold,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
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
