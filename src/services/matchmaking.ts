import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { generateDefaultHandle, STARTING_ELO } from '../game/rules';
import type { MatchHistoryEntry, QueueEntry, UserProfile } from '../types/game';
import { getFirebaseDb, handleFirestoreError, OperationType } from './firebase';

const QUEUE_STALE_MS = 90_000;

export async function ensureUserProfile(
  uid: string,
  suggestedName?: string | null
): Promise<UserProfile> {
  const db = getFirebaseDb();
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const cleanName = (suggestedName?.trim() || generateDefaultHandle()).slice(0, 32);
    const newProfile: UserProfile = {
      uid,
      displayName: cleanName,
      elo: STARTING_ELO,
      wins: 0,
      losses: 0,
      draws: 0,
      streak: 0,
      bestStreak: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    return {
      ...newProfile,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updatePlayerHandle(uid: string, displayName: string): Promise<string> {
  const db = getFirebaseDb();
  const trimmed = displayName.trim().slice(0, 32);
  if (!trimmed) {
    throw new Error('Handle cannot be empty.');
  }
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: trimmed,
      updatedAt: serverTimestamp(),
    });
    return trimmed;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadMatchHistory(uid: string): Promise<MatchHistoryEntry[]> {
  const db = getFirebaseDb();
  const path = `users/${uid}/history`;
  try {
    const q = query(
      collection(db, 'users', uid, 'history'),
      orderBy('endedAt', 'desc'),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MatchHistoryEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function leaveMatchmakingQueue(uid: string): Promise<void> {
  const db = getFirebaseDb();
  const path = `queue/${uid}`;
  try {
    await deleteDoc(doc(db, 'queue', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function findOrJoinQueue(
  profile: UserProfile,
  onMatchFound: (matchId: string) => void,
  onError: (err: Error) => void
): Promise<() => Promise<void>> {
  const db = getFirebaseDb();
  let stopped = false;
  let unsubQueue: Unsubscribe | null = null;
  let heartbeatTimer: number | null = null;

  const cleanup = async () => {
    stopped = true;
    if (unsubQueue) {
      unsubQueue();
      unsubQueue = null;
    }
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    try {
      await deleteDoc(doc(db, 'queue', profile.uid));
    } catch {
      // Safe to ignore if already removed or matched
    }
  };

  // 1. Clean any leftover ticket belonging to us first
  try {
    await deleteDoc(doc(db, 'queue', profile.uid));
  } catch {
    // ignore
  }

  // 2. Search for waiting opponents in the queue
  try {
    const waitingQuery = query(
      collection(db, 'queue'),
      where('status', '==', 'waiting'),
      limit(10)
    );
    const waitingSnap = await getDocs(waitingQuery);
    const nowMs = Date.now();

    const candidates = waitingSnap.docs
      .map((d) => d.data() as QueueEntry & { updatedAt?: { toMillis?: () => number } })
      .filter((entry) => {
        if (entry.uid === profile.uid) return false;
        const updatedMs = entry.updatedAt?.toMillis ? entry.updatedAt.toMillis() : nowMs;
        return nowMs - updatedMs < QUEUE_STALE_MS;
      });

    for (const candidate of candidates) {
      if (stopped) return cleanup;
      const newMatchRef = doc(collection(db, 'matches'));
      const candidateQueueRef = doc(db, 'queue', candidate.uid);

      try {
        const claimed = await runTransaction(db, async (tx) => {
          const qSnap = await tx.get(candidateQueueRef);
          if (!qSnap.exists()) return false;
          const qData = qSnap.data() as QueueEntry;
          if (qData.status !== 'waiting') return false;

          tx.set(newMatchRef, {
            player1Id: candidate.uid,
            player2Id: profile.uid,
            player1Name: candidate.displayName.slice(0, 32),
            player2Name: profile.displayName.slice(0, 32),
            player1Elo: candidate.elo,
            player2Elo: profile.elo,
            status: 'countdown',
            currentRound: 1,
            p1Score: 0,
            p2Score: 0,
            p1Ready: true,
            p2Ready: true,
            p1LastSeenAt: serverTimestamp(),
            p2LastSeenAt: serverTimestamp(),
            roundStartedAtMs: 0,
            p1Loss: null,
            p2Loss: null,
            lastRoundOutcome: null,
            winnerId: '',
            forfeitBy: '',
            p1Rematch: false,
            p2Rematch: false,
            rematchMatchId: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          tx.update(candidateQueueRef, {
            status: 'matched',
            matchId: newMatchRef.id,
            updatedAt: serverTimestamp(),
          });

          return true;
        });

        if (claimed) {
          onMatchFound(newMatchRef.id);
          return async () => {
            stopped = true;
          };
        }
      } catch {
        // Another player may have claimed this candidate simultaneously; try next
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'queue');
  }

  if (stopped) return cleanup;

  // 3. No live candidate found: enqueue ourselves and wait for an opponent to claim us
  const myQueueRef = doc(db, 'queue', profile.uid);
  const myQueuePath = `queue/${profile.uid}`;

  try {
    await setDoc(myQueueRef, {
      uid: profile.uid,
      displayName: profile.displayName.slice(0, 32),
      elo: profile.elo,
      status: 'waiting',
      matchId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, myQueuePath);
  }

  unsubQueue = onSnapshot(
    myQueueRef,
    (snap) => {
      if (stopped || !snap.exists()) return;
      const data = snap.data() as QueueEntry;
      if (data.status === 'matched' && data.matchId) {
        stopped = true;
        if (heartbeatTimer !== null) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (unsubQueue) {
          unsubQueue();
          unsubQueue = null;
        }
        // Clean up our queue ticket after entering match
        void deleteDoc(myQueueRef).catch(() => {});
        onMatchFound(data.matchId);
      }
    },
    (error) => {
      onError(error);
    }
  );

  // Refresh queue timestamp every 20s so our ticket never looks stale
  heartbeatTimer = window.setInterval(() => {
    if (stopped) return;
    void updateDoc(myQueueRef, {
      displayName: profile.displayName.slice(0, 32),
      elo: profile.elo,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }, 20_000);

  return cleanup;
}
