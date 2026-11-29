import type { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreError';
import { fetchJson } from '../utils/apiClient';
import { isValidDemographicProfile } from '../utils/validation';
import type {
  AirQualitySnapshot,
  AlertThresholdLevel,
  AuraAdvisoryResponse,
  DemographicProfile,
} from '../types/airQuality';
import type { SavedAlertPrefs, SavedProfilePrefs } from '../contexts/AuthContext';

export function sanitizeFirestoreId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100) || `item_${Date.now()}`;
}

export async function syncUserDocsAndSql(firebaseUser: User): Promise<{
  alertPrefs: SavedAlertPrefs | null;
  profilePrefs: SavedProfilePrefs | null;
}> {
  try {
    const token = await firebaseUser.getIdToken();
    await fetchJson('/api/auth/sync', {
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

  let alertPrefs: SavedAlertPrefs | null = null;
  let profilePrefs: SavedProfilePrefs | null = null;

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
    } else {
      const data = existingSnap.data();
      if (
        typeof data.alertsEnabled === 'boolean' &&
        (data.alertThreshold === 'below-good' || data.alertThreshold === 'below-moderate')
      ) {
        alertPrefs = {
          alertsEnabled: data.alertsEnabled,
          alertThreshold: data.alertThreshold,
        };
      }
      if (isValidDemographicProfile(data.preferredDemographic)) {
        profilePrefs = {
          preferredDemographic: data.preferredDemographic,
          ...(typeof data.customPrompt === 'string' && data.customPrompt.trim().length > 0
            ? { customPrompt: data.customPrompt }
            : {}),
        };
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

  return { alertPrefs, profilePrefs };
}

export async function pinCityDoc(uid: string, snapshot: AirQualitySnapshot): Promise<void> {
  const docId = sanitizeFirestoreId(
    `${snapshot.location.name}_${snapshot.location.latitude.toFixed(2)}_${snapshot.location.longitude.toFixed(2)}`
  );
  const path = `users/${uid}/savedLocations/${docId}`;
  try {
    const ref = doc(db, 'users', uid, 'savedLocations', docId);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...(snapshot.usAqi !== null ? { lastAqi: Math.round(snapshot.usAqi) } : {}),
        lastCategory: snapshot.category.slice(0, 60),
      });
    } else {
      await setDoc(ref, {
        uid,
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
}

export async function deleteUserSubdoc(
  uid: string,
  collectionName: 'savedLocations' | 'advisories',
  docId: string
): Promise<void> {
  const path = `users/${uid}/${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAdvisoryDoc(
  uid: string,
  snapshot: AirQualitySnapshot,
  advisory: AuraAdvisoryResponse,
  demographic: DemographicProfile,
  activity: string
): Promise<void> {
  const docId = sanitizeFirestoreId(`adv_${Date.now()}`);
  const path = `users/${uid}/advisories/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'advisories', docId), {
      uid,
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
}

export async function updateProfilePrefsDoc(
  uid: string,
  demographic: DemographicProfile,
  customPrompt?: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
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
}

export async function updateAlertPrefsDoc(
  uid: string,
  alertsEnabled: boolean,
  alertThreshold: AlertThresholdLevel
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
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
}
