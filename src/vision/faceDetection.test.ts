import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEAR,
  computeHeadYawDeg,
  computeSmileMetrics,
  DETECTION_THRESHOLDS,
  evaluateFaceFrame,
  FACE_LANDMARKS,
  FaceEventTracker,
  type NormalizedLandmark,
} from './faceDetection';

function createNeutralFace(): NormalizedLandmark[] {
  const pts: NormalizedLandmark[] = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0 }));

  // Frame bounds: forehead top, chin bottom, cheeks wide
  pts[FACE_LANDMARKS.FOREHEAD] = { x: 0.5, y: 0.2 };
  pts[FACE_LANDMARKS.CHIN] = { x: 0.5, y: 0.8 };
  pts[FACE_LANDMARKS.LEFT_CHEEK] = { x: 0.3, y: 0.5 };
  pts[FACE_LANDMARKS.RIGHT_CHEEK] = { x: 0.7, y: 0.5 };
  pts[FACE_LANDMARKS.NOSE_TIP] = { x: 0.5, y: 0.52 };

  // Left eye (open EAR ~ 0.30)
  pts[33] = { x: 0.38, y: 0.40 };
  pts[133] = { x: 0.44, y: 0.40 };
  pts[160] = { x: 0.40, y: 0.391 };
  pts[158] = { x: 0.42, y: 0.391 };
  pts[144] = { x: 0.40, y: 0.409 };
  pts[153] = { x: 0.42, y: 0.409 };

  // Right eye (open EAR ~ 0.30)
  pts[362] = { x: 0.56, y: 0.40 };
  pts[263] = { x: 0.62, y: 0.40 };
  pts[385] = { x: 0.58, y: 0.391 };
  pts[387] = { x: 0.60, y: 0.391 };
  pts[380] = { x: 0.58, y: 0.409 };
  pts[373] = { x: 0.60, y: 0.409 };

  // Neutral mouth (width ~ 0.14 on 0.40 cheek span = 0.35, corners level)
  pts[FACE_LANDMARKS.MOUTH_LEFT] = { x: 0.43, y: 0.65 };
  pts[FACE_LANDMARKS.MOUTH_RIGHT] = { x: 0.57, y: 0.65 };
  pts[FACE_LANDMARKS.LIP_INNER_TOP] = { x: 0.50, y: 0.648 };
  pts[FACE_LANDMARKS.LIP_INNER_BOTTOM] = { x: 0.50, y: 0.652 };

  return pts;
}

test('computeEAR distinguishes open eyes vs closed eyes', () => {
  const face = createNeutralFace();
  const openEar = computeEAR(face, FACE_LANDMARKS.LEFT_EYE);
  assert.ok(openEar > 0.25, `Expected open EAR > 0.25, got ${openEar}`);

  // Close eyelids
  face[160].y = 0.399;
  face[158].y = 0.399;
  face[144].y = 0.401;
  face[153].y = 0.401;

  const closedEar = computeEAR(face, FACE_LANDMARKS.LEFT_EYE);
  assert.ok(closedEar < DETECTION_THRESHOLDS.EAR_BLINK_THRESHOLD, `Expected closed EAR < 0.20, got ${closedEar}`);
});

test('computeSmileMetrics distinguishes neutral face from wide smile', () => {
  const neutral = createNeutralFace();
  const neutralSmile = computeSmileMetrics(neutral);
  assert.ok(neutralSmile.smileScore < DETECTION_THRESHOLDS.SMILE_SCORE_THRESHOLD);

  // Pull mouth corners wide and upward + slight laugh opening
  neutral[FACE_LANDMARKS.MOUTH_LEFT] = { x: 0.38, y: 0.62 };
  neutral[FACE_LANDMARKS.MOUTH_RIGHT] = { x: 0.62, y: 0.62 };
  neutral[FACE_LANDMARKS.LIP_INNER_TOP] = { x: 0.50, y: 0.64 };
  neutral[FACE_LANDMARKS.LIP_INNER_BOTTOM] = { x: 0.50, y: 0.68 };

  const bigSmile = computeSmileMetrics(neutral);
  assert.ok(
    bigSmile.smileScore >= DETECTION_THRESHOLDS.SMILE_SCORE_THRESHOLD,
    `Expected smileScore >= ${DETECTION_THRESHOLDS.SMILE_SCORE_THRESHOLD}, got ${bigSmile.smileScore}`
  );
});

test('computeHeadYawDeg detects > 45 deg head turn', () => {
  const face = createNeutralFace();
  assert.ok(Math.abs(computeHeadYawDeg(face)) < 5);

  // Move nose tip strongly toward right cheek
  face[FACE_LANDMARKS.NOSE_TIP].x = 0.66; // mid=0.5, halfSpan=0.2 => normalized=0.8 => asin(0.8) ~ 53°
  const yaw = computeHeadYawDeg(face);
  assert.ok(yaw > DETECTION_THRESHOLDS.HEAD_YAW_DEG_THRESHOLD, `Expected yaw > 45, got ${yaw}`);
});

test('FaceEventTracker enforces duration thresholds (blink >150ms, smile >300ms, lookaway >500ms)', () => {
  const tracker = new FaceEventTracker();
  const neutral = evaluateFaceFrame(createNeutralFace());

  // 100ms neutral -> no loss
  let metrics = tracker.update(neutral, 100, 100);
  assert.equal(metrics.activeLoss, null);

  // Brief blink 100ms -> not yet >150ms
  const blinkingFace = createNeutralFace();
  for (const idx of [160, 158, 385, 387]) blinkingFace[idx].y = 0.3995;
  for (const idx of [144, 153, 380, 373]) blinkingFace[idx].y = 0.4005;
  const blinkFrame = evaluateFaceFrame(blinkingFace);

  metrics = tracker.update(blinkFrame, 100, 200);
  assert.equal(metrics.activeLoss, null);

  // Another 60ms -> total 160ms > 150ms -> triggers 'blink'
  metrics = tracker.update(blinkFrame, 60, 260);
  assert.equal(metrics.activeLoss, 'blink');

  // Reset and test lookaway >500ms
  tracker.reset();
  const missingFrame = evaluateFaceFrame(null);
  metrics = tracker.update(missingFrame, 250, 500);
  assert.equal(metrics.activeLoss, null);
  metrics = tracker.update(missingFrame, 250, 750);
  assert.equal(metrics.activeLoss, 'lookaway');
});
