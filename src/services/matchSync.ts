import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { calculateMatchEloUpdate, resolveRoundFromLosses } from '../game/rules';
import type { LossReason, MatchDoc, UserProfile } from '../types/game';
import { getFirebaseDb, handleFirestoreError, OperationType } from './firebase';

export function subscribeToMatch(
  matchId: string,
  onUpdate: (match: MatchDoc) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const db = getFirebaseDb();
  const path = `matches/${matchId}`;
  const ref = doc(db, 'matches', matchId);

  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onUpdate({ id: snap.id, ...(snap.data() as Omit<MatchDoc, 'id'>) });
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function updateMatchPresence(
  matchId: string,
  isPlayer1: boolean,
  ready: boolean
): Promise<void> {
  const db = getFirebaseDb();
  const path = `matches/${matchId}`;
  const ref = doc(db, 'matches', matchId);
  try {
    if (isPlayer1) {
      await updateDoc(ref, {
        p1Ready: ready,
        p1LastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        p2Ready: ready,
        p2LastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    // Swallow benign errors if match already transitioned to completed concurrently
    const msg = error instanceof Error ? error.message : String(error);
    if (!msg.includes('permission') && !msg.includes('PERMISSION_DENIED')) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function reportOwnLoss(
  matchId: string,
  isPlayer1: boolean,
  reason: LossReason,
  clientTs: number
): Promise<void> {
  const db = getFirebaseDb();
  const path = `matches/${matchId}`;
  const ref = doc(db, 'matches', matchId);

  try {
    const lossField = isPlayer1 ? 'p1Loss' : 'p2Loss';
    await updateDoc(ref, {
      [lossField]: {
        reason,
        clientTs: Math.round(clientTs),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    // Benign race if round already resolved before this write landed
    if (!msg.includes('PERMISSION_DENIED') && !msg.includes('permission')) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function transitionCountdownToActive(matchId: string): Promise<void> {
  const db = getFirebaseDb();
  const ref = doc(db, 'matches', matchId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Omit<MatchDoc, 'id'>;
      if (data.status !== 'countdown') return;
      if (!data.p1Ready || !data.p2Ready) return;

      tx.update(ref, {
        status: 'active',
        roundStartedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Benign contention if both clients attempt transition simultaneously
  }
}

export async function resolveRoundOnServer(matchId: string): Promise<void> {
  const db = getFirebaseDb();
  const ref = doc(db, 'matches', matchId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Omit<MatchDoc, 'id'>;
      if (data.status !== 'active') return;

      const resolved = resolveRoundFromLosses({
        player1Id: data.player1Id,
        player2Id: data.player2Id,
        currentRound: data.currentRound,
        p1Score: data.p1Score,
        p2Score: data.p2Score,
        p1Loss: data.p1Loss,
        p2Loss: data.p2Loss,
        resolvedAtMs: Date.now(),
      });

      if (!resolved) return;

      tx.update(ref, {
        status: resolved.status,
        p1Score: resolved.p1Score,
        p2Score: resolved.p2Score,
        lastRoundOutcome: resolved.lastRoundOutcome,
        winnerId: resolved.winnerId,
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Benign contention if opponent transaction already resolved this round
  }
}

export async function advanceToNextRound(matchId: string): Promise<void> {
  const db = getFirebaseDb();
  const ref = doc(db, 'matches', matchId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Omit<MatchDoc, 'id'>;
      if (data.status !== 'round_over') return;

      tx.update(ref, {
        status: 'countdown',
        currentRound: data.currentRound + 1,
        p1Loss: null,
        p2Loss: null,
        roundStartedAtMs: 0,
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Benign contention if opponent already advanced
  }
}

export async function forfeitOrClaimDisconnect(
  matchId: string,
  forfeitUid: string,
  winnerUid: string
): Promise<boolean> {
  const db = getFirebaseDb();
  const ref = doc(db, 'matches', matchId);

  try {
    const claimed = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return false;
      const data = snap.data() as Omit<MatchDoc, 'id'>;
      if (data.status === 'completed') return false;

      tx.update(ref, {
        status: 'completed',
        winnerId: winnerUid,
        forfeitBy: forfeitUid,
        lastRoundOutcome: {
          roundNumber: data.currentRound,
          winnerId: winnerUid,
          loserId: forfeitUid,
          reason: 'disconnect',
          resolvedAtMs: Date.now(),
        },
        updatedAt: serverTimestamp(),
      });
      return true;
    });
    return claimed;
  } catch {
    return false;
  }
}

export async function requestRematch(matchId: string, isPlayer1: boolean): Promise<void> {
  const db = getFirebaseDb();
  const path = `matches/${matchId}`;
  const ref = doc(db, 'matches', matchId);
  try {
    await updateDoc(ref, {
      [isPlayer1 ? 'p1Rematch' : 'p2Rematch']: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createRematchIfReady(oldMatch: MatchDoc): Promise<string | null> {
  if (!oldMatch.p1Rematch || !oldMatch.p2Rematch || oldMatch.rematchMatchId) {
    return oldMatch.rematchMatchId || null;
  }

  const db = getFirebaseDb();
  const oldRef = doc(db, 'matches', oldMatch.id);
  const newRef = doc(collection(db, 'matches'));

  try {
    const createdId = await runTransaction(db, async (tx) => {
      const snap = await tx.get(oldRef);
      if (!snap.exists()) return null;
      const current = snap.data() as Omit<MatchDoc, 'id'>;
      if (current.rematchMatchId) return current.rematchMatchId;
      if (!current.p1Rematch || !current.p2Rematch) return null;

      tx.set(newRef, {
        player1Id: current.player1Id,
        player2Id: current.player2Id,
        player1Name: current.player1Name,
        player2Name: current.player2Name,
        player1Elo: current.player1Elo,
        player2Elo: current.player2Elo,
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

      tx.update(oldRef, {
        rematchMatchId: newRef.id,
        updatedAt: serverTimestamp(),
      });

      return newRef.id;
    });

    return createdId;
  } catch {
    return null;
  }
}

export async function recordCompletedMatchStats(
  uid: string,
  match: MatchDoc
): Promise<{ updatedProfile: UserProfile; eloDelta: number } | null> {
  if (match.status !== 'completed' || !match.winnerId) return null;

  const db = getFirebaseDb();
  const userRef = doc(db, 'users', uid);
  const historyRef = doc(db, 'users', uid, 'history', match.id);

  const isPlayer1 = match.player1Id === uid;
  const didWin = match.winnerId === uid;
  const result: 'win' | 'loss' = didWin ? 'win' : 'loss';
  const opponentName = isPlayer1 ? match.player2Name : match.player1Name;
  const myScore = isPlayer1 ? match.p1Score : match.p2Score;
  const opponentScore = isPlayer1 ? match.p2Score : match.p1Score;
  const winReason = match.forfeitBy
    ? 'disconnect'
    : match.lastRoundOutcome?.reason || 'blink';

  try {
    const outcome = await runTransaction(db, async (tx) => {
      const existingHistory = await tx.get(historyRef);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) return null;

      const currentProfile = userSnap.data() as UserProfile;
      if (existingHistory.exists()) {
        // Already recorded idempotently
        const prevEntry = existingHistory.data() as { eloDelta: number };
        return { updatedProfile: currentProfile, eloDelta: prevEntry.eloDelta };
      }

      const nextStats = calculateMatchEloUpdate(currentProfile, result);

      tx.update(userRef, {
        elo: nextStats.elo,
        wins: nextStats.wins,
        losses: nextStats.losses,
        draws: nextStats.draws,
        streak: nextStats.streak,
        bestStreak: nextStats.bestStreak,
        updatedAt: serverTimestamp(),
      });

      tx.set(historyRef, {
        matchId: match.id,
        ownerId: uid,
        opponentName: opponentName.slice(0, 32),
        result,
        eloDelta: nextStats.eloDelta,
        eloAfter: nextStats.elo,
        myScore,
        opponentScore,
        winReason: String(winReason).slice(0, 48),
        endedAt: serverTimestamp(),
      });

      return {
        updatedProfile: {
          ...currentProfile,
          elo: nextStats.elo,
          wins: nextStats.wins,
          losses: nextStats.losses,
          draws: nextStats.draws,
          streak: nextStats.streak,
          bestStreak: nextStats.bestStreak,
        },
        eloDelta: nextStats.eloDelta,
      };
    });

    return outcome;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/history/${match.id}`);
  }
}
