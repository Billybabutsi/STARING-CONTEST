# Stare Duel — Security Specification & Dirty Dozen Payloads

## 1. Data Invariants
1. **User Profile Integrity**: A `users/{userId}` document can only be created/read/updated by `request.auth.uid == userId`. Starting ELO must be `1000` with `0` wins, `0` losses, `0` draws, and `0` streaks. ELO updates can only shift by `[ -20, +25 ]` per completed match.
2. **Match History Integrity**: A `users/{userId}/history/{matchId}` entry can only be written by `userId` and must reference an existing `/matches/{matchId}` document.
3. **Queue Ownership & Atomic Matching**: A player can only create or delete `queue/{uid}` for their own UID. Transitioning someone else's queue ticket from `waiting` to `matched` requires atomically creating the referenced `/matches/{matchId}` document (`existsAfter`).
4. **Match Self-Report Anti-Cheat**: Inside `matches/{matchId}`, Player 1 can ONLY write `p1Loss`, `p1Ready`, `p1LastSeenMs`, and `p1Rematch`. Player 2 can ONLY write `p2Loss`, `p2Ready`, `p2LastSeenMs`, and `p2Rematch`. Neither player can write the opponent's loss event.
5. **Round Outcome Integrity**: Resolving a round (`active` -> `round_over` or `completed`) is rejected unless at least one loss (`p1Loss != null || p2Loss != null`) exists on the document, and the awarded winner/scores match the loss timestamps.
6. **Terminal State Locking**: Once a match reaches `status == 'completed'`, scores, `winnerId`, `forfeitBy`, and `status` are immutable forever; only rematch opt-in fields may change.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Profile Read**: Anonymous/unauthenticated user attempts `get(/users/alice)`. -> `PERMISSION_DENIED`
2. **Profile Scraping**: Signed-in user attempts `list(/users)`. -> `PERMISSION_DENIED`
3. **Initial ELO Spoofing**: User creates `users/{myUid}` with `elo: 2500, wins: 50`. -> `PERMISSION_DENIED`
4. **ELO Inflation Hack**: User updates `users/{myUid}` with `elo: existing.elo + 500`. -> `PERMISSION_DENIED`
5. **Shadow Field Injection on Profile**: User updates `users/{myUid}` with `{ displayName: "Pro", isAdmin: true }`. -> `PERMISSION_DENIED`
6. **Queue Impersonation**: User A attempts to create `queue/{userB}`. -> `PERMISSION_DENIED`
7. **Orphaned Queue Hijack**: User A updates `queue/{userB}` to `status: "matched", matchId: "fakeMatch"` without creating `/matches/fakeMatch`. -> `PERMISSION_DENIED`
8. **Opponent Loss Sabotage**: Player 1 attempts to update `matches/{matchId}` setting `p2Loss: { reason: "blink", clientTs: 123 }`. -> `PERMISSION_DENIED`
9. **Phantom Round Resolution**: Player 1 attempts to resolve a round (`status: "round_over", p1Score: 1`) while both `p1Loss == null` and `p2Loss == null`. -> `PERMISSION_DENIED`
10. **Outcome Tampering**: Player 1 blinks (`p1Loss != null, p2Loss == null`), yet attempts to resolve the round with `winnerId: player1Id`. -> `PERMISSION_DENIED`
11. **Post-Match Score Tampering**: After `status == "completed"`, Player 2 attempts to update `winnerId: player2Id` or `p2Score: 2`. -> `PERMISSION_DENIED`
12. **ID Poisoning**: Attacker attempts to create `matches/<1500-char-invalid-id>` or inject a 5KB `displayName`. -> `PERMISSION_DENIED`
