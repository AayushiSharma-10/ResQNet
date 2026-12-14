import type { IncidentType, IncidentSeverity } from '@prisma/client';
import { env } from '../config/env.js';

const incidentTypeKeywords: Record<IncidentType, string[]> = {
  MEDICAL: ['injury', 'pain', 'stroke', 'heart', 'bleeding', 'medical', 'accident', 'sos', 'unconscious'],
  FIRE: ['fire', 'smoke', 'burning', 'explosion'],
  ROAD_ACCIDENT: ['accident', 'collision', 'crash', 'traffic', 'car', 'vehicle'],
  CRIME: ['theft', 'attack', 'assault', 'stolen', 'robbery', 'crime', 'gun'],
  NATURAL_DISASTER: ['storm', 'hurricane', 'earthquake', 'tsunami', 'natural'],
  FLOOD: ['flood', 'water rising', 'overflow', 'river'],
  EARTHQUAKE: ['quake', 'earthquake', 'shaking'],
  MISSING_PERSON: ['missing', 'lost person', 'person missing'],
  INFRASTRUCTURE_FAILURE: ['power outage', 'bridge collapse', 'water main', 'utility', 'infrastructure'],
  OTHER: ['other'],
};

const severityMap: Record<IncidentSeverity, number> = {
  LOW: 20,
  MEDIUM: 45,
  HIGH: 72,
  CRITICAL: 92,
};

export type DuplicateCandidate = {
  id: string;
  description: string;
  latitude?: number | null;
  longitude?: number | null;
  createdAt?: Date | string;
};

export const classifyIncident = (description: string) => {
  const text = description.toLowerCase();
  let bestType: IncidentType = 'OTHER';
  let bestScore = -1;

  for (const [type, keywords] of Object.entries(incidentTypeKeywords)) {
    const score = keywords.reduce((total, keyword) => total + (text.includes(keyword) ? 2 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      bestType = type as IncidentType;
    }
  }

  return {
    type: bestType,
    confidence: Math.min(0.96, 0.55 + bestScore * 0.08),
  };
};

export const assessSeverity = (type: IncidentType, description: string, peopleAffected = 0, injuries = 0, hazards = '') => {
  const text = `${description} ${hazards}`.toLowerCase();
  let score = severityMap[type === 'ROAD_ACCIDENT' ? 'HIGH' : 'MEDIUM'] ?? 45;

  if (peopleAffected > 3) score += 14;
  if (injuries > 0) score += 10;
  if (text.includes('chest pain') || text.includes('shortness of breath') || text.includes('stroke') || text.includes('bleeding') || text.includes('unconscious')) score += 18;
  if (text.includes('fire') || text.includes('smoke')) score += 12;
  if (text.includes('critical') || text.includes('multiple injured') || text.includes('sos')) score += 16;
  if (text.includes('flood') || text.includes('earthquake')) score += 8;

  const clamped = Math.min(100, Math.max(10, score));
  const severity: IncidentSeverity = clamped >= 85 ? 'CRITICAL' : clamped >= 65 ? 'HIGH' : clamped >= 40 ? 'MEDIUM' : 'LOW';

  return {
    severity,
    score: clamped,
    explanation: `AI reviewed the incoming report and found ${severity.toLowerCase()} risk based on incident category, affected persons, injuries, and reported hazards.`,
    requiresHumanConfirmation: severity === 'CRITICAL' || severity === 'HIGH',
  };
};

const haversineKm = (lat1?: number | null, lon1?: number | null, lat2?: number | null, lon2?: number | null) => {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return Number.POSITIVE_INFINITY;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const detectDuplicate = (
  newDescription: string,
  existingReports: DuplicateCandidate[],
  location?: { latitude?: number | null; longitude?: number | null },
) => {
  const normalized = newDescription.toLowerCase();
  const words = normalized.split(/\s+/).filter((word) => word.length > 3);

  let best: { report: DuplicateCandidate; similarity: number } | null = null;
  for (const report of existingReports) {
    const reportWords = report.description.toLowerCase().split(/\s+/).filter(Boolean);
    const overlap = reportWords.filter((word) => normalized.includes(word) && word.length > 3).length;
    const similarity = words.length ? Math.min(99, Math.round((overlap / Math.max(words.length, 1)) * 100)) : 0;
    const nearby = haversineKm(location?.latitude, location?.longitude, report.latitude, report.longitude) <= 1.5;
    if ((similarity >= 40 && nearby) || overlap >= 4) {
      if (!best || similarity > best.similarity) best = { report, similarity: nearby ? Math.max(similarity, 70) : similarity };
    }
  }

  if (!best) {
    return { duplicate: false, similarity: 0, message: 'No likely duplicate detected.', incidentId: null };
  }

  return {
    duplicate: true,
    similarity: best.similarity,
    incidentId: best.report.id,
    message: `Possible duplicate incident — ${best.similarity}% similarity with a nearby report.`,
  };
};

export const recommendResources = (severity: IncidentSeverity, type: IncidentType, peopleAffected = 1) => {
  const baseResources = [
    { type: 'ambulance', count: severity === 'CRITICAL' ? 2 : peopleAffected > 1 ? 1 : 1 },
    { type: 'fire_unit', count: type === 'FIRE' || severity === 'CRITICAL' ? 1 : 0 },
    { type: 'police_unit', count: type === 'CRIME' || type === 'ROAD_ACCIDENT' ? 1 : 0 },
    { type: 'rescue_team', count: severity === 'CRITICAL' ? 1 : 0 },
    { type: 'hospital_alert', count: type === 'MEDICAL' || severity === 'HIGH' || severity === 'CRITICAL' ? 1 : 0 },
  ];

  const resources = baseResources.filter((resource) => resource.count > 0).map((resource) => ({ ...resource, label: resource.type }));
  return {
    resources,
    summary: `Recommended response: ${resources.map((r) => `${r.count} ${r.label.replace('_', ' ')}`).join(', ')}. A dispatcher must confirm before units are sent.`,
  };
};

export const summarizeIncident = (incident: { title: string; type: IncidentType; severity: IncidentSeverity; description: string; locationName?: string | null }) => ({
  summary: `${incident.severity} ${incident.type.toLowerCase().replace(/_/g, ' ')} reported at ${incident.locationName ?? 'unknown location'}. ${incident.description.slice(0, 120)}${incident.description.length > 120 ? '...' : ''}`,
  decisionSupport: 'This assessment is decision support only. A human dispatcher must review severity, duplicates, and resource recommendations before dispatch.',
});

export const predictRisk = (area: string, incidentCount: number) => ({
  area,
  probability: Math.min(96, 35 + incidentCount * 12),
  estimate: `Elevated probability of additional incidents in ${area} based on recent report volume.`,
});

export const buildAIAssessment = (
  incident: {
    type: IncidentType;
    description: string;
    severity?: IncidentSeverity;
    locationName?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    peopleAffected?: number;
    injuries?: number;
    hazards?: string;
  },
  existingReports: DuplicateCandidate[] = [],
) => {
  const classification = classifyIncident(incident.description);
  const type = incident.type && incident.type !== 'OTHER' ? incident.type : classification.type;
  const severity = assessSeverity(type, incident.description, incident.peopleAffected ?? 0, incident.injuries ?? 0, incident.hazards ?? '');
  const duplicate = detectDuplicate(incident.description, existingReports, {
    latitude: incident.latitude,
    longitude: incident.longitude,
  });
  const resources = recommendResources(severity.severity, type, incident.peopleAffected ?? 1);
  const summary = summarizeIncident({
    title: incident.description.slice(0, 40),
    type,
    severity: severity.severity,
    description: incident.description,
    locationName: incident.locationName,
  });
  const risk = predictRisk(incident.locationName ?? 'current zone', incident.peopleAffected ?? 1);

  return {
    classification: { ...classification, type },
    severity,
    duplicate,
    resources,
    summary,
    risk,
    provider: 'local-fallback',
  };
};

export const assessWithService = async (
  incident: Parameters<typeof buildAIAssessment>[0],
  existingReports: DuplicateCandidate[] = [],
) => {
  const fallback = buildAIAssessment(incident, existingReports);
  if (!env.AI_SERVICE_URL) return fallback;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const response = await fetch(`${env.AI_SERVICE_URL.replace(/\/$/, '')}/triage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: incident.description,
        type: incident.type,
        locationName: incident.locationName,
        latitude: incident.latitude,
        longitude: incident.longitude,
        peopleAffected: incident.peopleAffected ?? 0,
        injuries: incident.injuries ?? 0,
        hazards: incident.hazards ?? '',
        existingReports: existingReports.map((report) => ({
          id: report.id,
          description: report.description,
          latitude: report.latitude,
          longitude: report.longitude,
        })),
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!response.ok) return fallback;
    const payload = (await response.json()) as Record<string, unknown>;
    return { ...fallback, ...payload, provider: 'fastapi' };
  } catch {
    return fallback;
  }
};
