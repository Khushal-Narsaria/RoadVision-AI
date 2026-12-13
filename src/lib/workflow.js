// Domain vocabulary shared by every screen. Mirrors backend/app/models.py.

export const SEVERITIES = ['minor', 'moderate', 'severe', 'critical'];
export const STATUSES = ['reported', 'verified', 'in_progress', 'resolved', 'rejected'];
export const OPEN_STATUSES = ['reported', 'verified', 'in_progress'];

export const DAMAGE_TYPES = [
  'pothole',
  'alligator_crack',
  'longitudinal_crack',
  'transverse_crack',
  'surface_damage',
  'manhole_drain',
  'other',
];

export const DAMAGE_LABELS = {
  pothole: 'Pothole',
  alligator_crack: 'Alligator crack',
  longitudinal_crack: 'Longitudinal crack',
  transverse_crack: 'Transverse crack',
  surface_damage: 'Surface damage',
  manhole_drain: 'Manhole or drain',
  other: 'Other',
};

export const SEVERITY_LABELS = {
  minor: 'Minor',
  moderate: 'Moderate',
  severe: 'Severe',
  critical: 'Critical',
};

export const SEVERITY_HINTS = {
  minor: 'Cosmetic, no risk to traffic yet',
  moderate: 'Noticeable, drivers slow down',
  severe: 'Forces swerving or damages tyres',
  critical: 'Immediate danger, needs action within 48 h',
};

export const STATUS_LABELS = {
  reported: 'Reported',
  verified: 'Verified',
  in_progress: 'Repair underway',
  resolved: 'Resolved',
  rejected: 'Rejected',
};

/** Allowed status changes. Must match TRANSITIONS in backend/app/models.py. */
export const TRANSITIONS = {
  reported: ['verified', 'rejected'],
  verified: ['in_progress', 'rejected'],
  in_progress: ['resolved', 'verified'],
  resolved: ['in_progress'],
  rejected: ['reported'],
};

export const ACTION_LABELS = {
  'reported>verified': 'Verify',
  'reported>rejected': 'Reject',
  'verified>in_progress': 'Start repair',
  'verified>rejected': 'Reject',
  'in_progress>resolved': 'Mark resolved',
  'in_progress>verified': 'Pause repair',
  'resolved>in_progress': 'Reopen',
  'rejected>reported': 'Restore',
};

export const canTransition = (from, to) => (TRANSITIONS[from] || []).includes(to);
export const isOpen = (status) => OPEN_STATUSES.includes(status);
export const reportCode = (id) => `RV-${String(id).padStart(5, '0')}`;

/** Sort helper for work queues: most severe first, then oldest first. */
export function priorityCompare(a, b) {
  const sev = SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity);
  if (sev !== 0) return sev;
  return new Date(a.created_at) - new Date(b.created_at);
}

/**
 * Suggest a severity from a detection. Confidence says how sure the model is,
 * not how bad the damage is, so this uses the damage type and how much of the
 * photo the box covers. It is only a suggestion: the reporter decides.
 */
export function suggestSeverity(detection, width, height) {
  if (!detection || !width || !height) return null;
  const [x1, y1, x2, y2] = detection.box;
  const share = Math.max(0, ((x2 - x1) * (y2 - y1)) / (width * height));
  const pothole = detection.damage_type === 'pothole';
  if (pothole && share >= 0.12) return 'critical';
  if (share >= 0.25 || (pothole && share >= 0.04)) return 'severe';
  if (share >= 0.06 || pothole) return 'moderate';
  return 'minor';
}
