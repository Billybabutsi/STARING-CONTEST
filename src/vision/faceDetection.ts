import type { FaceDetectionMetrics, LossReason } from '../types/game';

/**
 * ============================================================================
 * STARE DUEL — FACE MESH DETECTION THRESHOLDS (TUNABLE CONSTANTS)
 * ============================================================================
 * Adjust these constants to tune sensitivity for blinks, smiles, and looking away.
 */
export const DETECTION_THRESHOLDS = {
  /**
   * BLINK: Eye Aspect Ratio (EAR) below this value counts as eyelids closed.
   * Standard EAR open is ~0.26–0.36; closed is ~0.08–0.18.
   */
  EAR_BLINK_THRESHOLD: 0.20,

  /**
   * BLINK DURATION: Both eyes must remain below EAR_BLINK_THRESHOLD for >150ms.
   */
  BLINK_HOLD_MS: 150,

  /**
   * SMILE / LAUGH:
   * - SMILE_SCORE_THRESHOLD: Combined normalized mouth-width stretch + lip-corner
   *   elevation + laugh opening score (0.00 neutral -> ~0.60+ big smile).
   * - Neutral relaxed mouth typically scores ~0.10–0.28.
   * - Genuine smile or laugh typically scores >= 0.48.
   */
  SMILE_SCORE_THRESHOLD: 0.48,

  /**
   * MAR_LAUGH_THRESHOLD: Mouth Aspect Ratio (vertical inner lip gap / mouth width)
   * for open-mouth laughing even if corners aren't super wide.
   */
  MAR_LAUGH_THRESHOLD: 0.38,

  /**
   * SMILE DURATION: Smile/laugh must be sustained for >300ms to trigger a loss.
   */
  SMILE_HOLD_MS: 300,

  /**
   * LOOK AWAY (HEAD YAW): Absolute horizontal head yaw angle in degrees (> 45°).
   */
  HEAD_YAW_DEG_THRESHOLD: 45,

  /**
   * LOOK AWAY (FRAME BOUNDS): Minimum margin inside normalized [0..1] camera frame
   * for nose tip and eye midpoint to be considered "centered".
   */
  FRAME_SAFE_MARGIN: 0.12,

  /**
   * LOOK AWAY DURATION: Face off-frame or head yaw > 45° sustained for >500ms.
   */
  LOOKAWAY_HOLD_MS: 500,
} as const;

export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
}

/**
 * MediaPipe Face Mesh (468-point topology) landmark indices used for detection:
 */
export const FACE_LANDMARKS = {
  // Left eye 6-point EAR loop: [outerCorner, topOuter, topInner, innerCorner, bottomInner, bottomOuter]
  LEFT_EYE: [33, 160, 158, 133, 153, 144] as const,
  // Right eye 6-point EAR loop: [outerCorner, topOuter, topInner, innerCorner, bottomInner, bottomOuter]
  RIGHT_EYE: [362, 385, 387, 263, 373, 380] as const,
  // Mouth corners & lip centers
  MOUTH_LEFT: 61,
  MOUTH_RIGHT: 291,
  LIP_INNER_TOP: 13,
  LIP_INNER_BOTTOM: 14,
  // Face pose & scale reference points
  NOSE_TIP: 1,
  FOREHEAD: 10,
  CHIN: 152,
  LEFT_CHEEK: 234,
  RIGHT_CHEEK: 454,
} as const;

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Computes Eye Aspect Ratio (EAR) using the 6-point eye contour:
 * EAR = (||p2 - p6|| + ||p3 - p5||) / (2 * ||p1 - p4||)
 */
export function computeEAR(
  landmarks: readonly NormalizedLandmark[],
  eyeIndices: readonly [number, number, number, number, number, number]
): number {
  const [p1Idx, p2Idx, p3Idx, p4Idx, p5Idx, p6Idx] = eyeIndices;
  const p1 = landmarks[p1Idx];
  const p2 = landmarks[p2Idx];
  const p3 = landmarks[p3Idx];
  const p4 = landmarks[p4Idx];
  const p5 = landmarks[p5Idx];
  const p6 = landmarks[p6Idx];

  if (!p1 || !p2 || !p3 || !p4 || !p5 || !p6) {
    return 0.3;
  }

  const verticalA = dist2D(p2, p6);
  const verticalB = dist2D(p3, p5);
  const horizontal = dist2D(p1, p4);

  if (horizontal <= 1e-6) {
    return 0.3;
  }

  return (verticalA + verticalB) / (2 * horizontal);
}

/**
 * Computes Mouth Aspect Ratio (MAR) and normalized smile intensity.
 * Combines:
 *  1) Mouth width ratio relative to cheek span (smiles stretch mouth horizontally)
 *  2) Corner lift relative to lip center (smiles pull corners up toward eyes; y decreases upward)
 *  3) Inner mouth opening ratio (laughs open mouth vertically)
 */
export function computeSmileMetrics(landmarks: readonly NormalizedLandmark[]): {
  mar: number;
  smileScore: number;
} {
  const leftCorner = landmarks[FACE_LANDMARKS.MOUTH_LEFT];
  const rightCorner = landmarks[FACE_LANDMARKS.MOUTH_RIGHT];
  const upperLip = landmarks[FACE_LANDMARKS.LIP_INNER_TOP];
  const lowerLip = landmarks[FACE_LANDMARKS.LIP_INNER_BOTTOM];
  const leftCheek = landmarks[FACE_LANDMARKS.LEFT_CHEEK];
  const rightCheek = landmarks[FACE_LANDMARKS.RIGHT_CHEEK];
  const forehead = landmarks[FACE_LANDMARKS.FOREHEAD];
  const chin = landmarks[FACE_LANDMARKS.CHIN];

  if (!leftCorner || !rightCorner || !upperLip || !lowerLip || !leftCheek || !rightCheek || !forehead || !chin) {
    return { mar: 0, smileScore: 0 };
  }

  const mouthWidth = dist2D(leftCorner, rightCorner);
  const mouthHeight = dist2D(upperLip, lowerLip);
  const cheekSpan = Math.max(1e-6, dist2D(leftCheek, rightCheek));
  const faceHeight = Math.max(1e-6, dist2D(forehead, chin));

  const mar = mouthWidth > 1e-6 ? mouthHeight / mouthWidth : 0;

  // Width ratio: neutral is ~0.32–0.38, smiling is ~0.44–0.56
  const widthRatio = mouthWidth / cheekSpan;
  const widthComponent = Math.max(0, (widthRatio - 0.35) / 0.16); // 0 at neutral, ~1.0 at wide smile

  // Corner lift: average corner Y vs lip center Y (remember image Y=0 is top!)
  const lipCenterY = (upperLip.y + lowerLip.y) / 2;
  const cornersAvgY = (leftCorner.y + rightCorner.y) / 2;
  const normalizedLift = (lipCenterY - cornersAvgY) / faceHeight;
  const liftComponent = Math.max(0, (normalizedLift + 0.005) / 0.045);

  // Laugh component if mouth opens wide
  const laughComponent = Math.max(0, (mar - 0.18) / 0.35);

  // Weighted composite score clamped to [0, 1]
  const rawScore = widthComponent * 0.45 + liftComponent * 0.40 + laughComponent * 0.35;
  const smileScore = Math.max(0, Math.min(1, rawScore));

  return { mar, smileScore };
}

/**
 * Estimates horizontal Head Yaw in degrees (-90 to +90) from nose tip relative to
 * left and right cheek edges. 0° = facing straight into camera.
 */
export function computeHeadYawDeg(landmarks: readonly NormalizedLandmark[]): number {
  const nose = landmarks[FACE_LANDMARKS.NOSE_TIP];
  const leftCheek = landmarks[FACE_LANDMARKS.LEFT_CHEEK];
  const rightCheek = landmarks[FACE_LANDMARKS.RIGHT_CHEEK];

  if (!nose || !leftCheek || !rightCheek) {
    return 0;
  }

  const midX = (leftCheek.x + rightCheek.x) / 2;
  const halfSpan = Math.max(1e-5, Math.abs(rightCheek.x - leftCheek.x) / 2);
  const normalizedOffset = Math.max(-1, Math.min(1, (nose.x - midX) / halfSpan));

  // Asymmetry ratio ~ sin(yaw)
  const yawRad = Math.asin(normalizedOffset);
  return (yawRad * 180) / Math.PI;
}

/**
 * Checks if the player's face landmarks are safely centered inside the frame.
 */
export function isFaceWithinFrame(landmarks: readonly NormalizedLandmark[]): boolean {
  const nose = landmarks[FACE_LANDMARKS.NOSE_TIP];
  const forehead = landmarks[FACE_LANDMARKS.FOREHEAD];
  const chin = landmarks[FACE_LANDMARKS.CHIN];

  if (!nose || !forehead || !chin) {
    return false;
  }

  const m = DETECTION_THRESHOLDS.FRAME_SAFE_MARGIN;
  return (
    nose.x >= m &&
    nose.x <= 1 - m &&
    nose.y >= m &&
    nose.y <= 1 - m &&
    forehead.y >= 0.02 &&
    chin.y <= 0.98
  );
}

/**
 * Evaluates raw landmarks into instantaneous frame metrics (without time accumulation).
 */
export function evaluateFaceFrame(landmarks: readonly NormalizedLandmark[] | null): {
  faceDetected: boolean;
  faceCentered: boolean;
  ear: number;
  leftEar: number;
  rightEar: number;
  mar: number;
  smileScore: number;
  headYawDeg: number;
} {
  if (!landmarks || landmarks.length < 468) {
    return {
      faceDetected: false,
      faceCentered: false,
      ear: 0,
      leftEar: 0,
      rightEar: 0,
      mar: 0,
      smileScore: 0,
      headYawDeg: 0,
    };
  }

  const leftEar = computeEAR(landmarks, FACE_LANDMARKS.LEFT_EYE);
  const rightEar = computeEAR(landmarks, FACE_LANDMARKS.RIGHT_EYE);
  const ear = (leftEar + rightEar) / 2;
  const { mar, smileScore } = computeSmileMetrics(landmarks);
  const headYawDeg = computeHeadYawDeg(landmarks);
  const inFrame = isFaceWithinFrame(landmarks);
  const faceCentered = inFrame && Math.abs(headYawDeg) <= DETECTION_THRESHOLDS.HEAD_YAW_DEG_THRESHOLD;

  return {
    faceDetected: true,
    faceCentered,
    ear,
    leftEar,
    rightEar,
    mar,
    smileScore,
    headYawDeg,
  };
}

/**
 * Stateful duration tracker for blink (>150ms), smile (>300ms), and lookaway (>500ms).
 * Decoupled from DOM/React so it can be unit-tested deterministically.
 */
export class FaceEventTracker {
  private blinkHeldMs = 0;
  private smileHeldMs = 0;
  private lookAwayHeldMs = 0;
  private lastDetectedEvent: { reason: LossReason; atMs: number } | null = null;

  public reset(): void {
    this.blinkHeldMs = 0;
    this.smileHeldMs = 0;
    this.lookAwayHeldMs = 0;
  }

  public update(
    frame: ReturnType<typeof evaluateFaceFrame>,
    dtMs: number,
    nowMs: number
  ): FaceDetectionMetrics {
    const clampedDt = Math.max(0, Math.min(dtMs, 250));

    // 1. LOOK AWAY check: face missing OR out of safe frame OR head yaw > 45 deg
    const isLookingAway =
      !frame.faceDetected ||
      !frame.faceCentered ||
      Math.abs(frame.headYawDeg) > DETECTION_THRESHOLDS.HEAD_YAW_DEG_THRESHOLD;

    if (isLookingAway) {
      this.lookAwayHeldMs += clampedDt;
    } else {
      this.lookAwayHeldMs = 0;
    }

    // 2. BLINK check: only evaluate when face is detected & not turned completely sideways
    const isBlinking =
      frame.faceDetected &&
      Math.abs(frame.headYawDeg) <= DETECTION_THRESHOLDS.HEAD_YAW_DEG_THRESHOLD &&
      frame.leftEar < DETECTION_THRESHOLDS.EAR_BLINK_THRESHOLD &&
      frame.rightEar < DETECTION_THRESHOLDS.EAR_BLINK_THRESHOLD;

    if (isBlinking) {
      this.blinkHeldMs += clampedDt;
    } else {
      this.blinkHeldMs = 0;
    }

    // 3. SMILE / LAUGH check
    const isSmiling =
      frame.faceDetected &&
      (frame.smileScore >= DETECTION_THRESHOLDS.SMILE_SCORE_THRESHOLD ||
        frame.mar >= DETECTION_THRESHOLDS.MAR_LAUGH_THRESHOLD);

    if (isSmiling) {
      this.smileHeldMs += clampedDt;
    } else {
      this.smileHeldMs = 0;
    }

    let activeLoss: LossReason | null = null;

    if (this.blinkHeldMs >= DETECTION_THRESHOLDS.BLINK_HOLD_MS) {
      activeLoss = 'blink';
    } else if (this.smileHeldMs >= DETECTION_THRESHOLDS.SMILE_HOLD_MS) {
      activeLoss = 'smile';
    } else if (this.lookAwayHeldMs >= DETECTION_THRESHOLDS.LOOKAWAY_HOLD_MS) {
      activeLoss = 'lookaway';
    }

    if (activeLoss) {
      this.lastDetectedEvent = { reason: activeLoss, atMs: nowMs };
    }

    return {
      faceDetected: frame.faceDetected,
      faceCentered: frame.faceCentered,
      ear: frame.ear,
      leftEar: frame.leftEar,
      rightEar: frame.rightEar,
      smileScore: frame.smileScore,
      mar: frame.mar,
      headYawDeg: frame.headYawDeg,
      blinkHeldMs: this.blinkHeldMs,
      smileHeldMs: this.smileHeldMs,
      lookAwayHeldMs: this.lookAwayHeldMs,
      activeLoss,
      lastDetectedEvent: this.lastDetectedEvent,
    };
  }
}
