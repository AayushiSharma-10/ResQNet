import { Router } from 'express';
import { z } from 'zod';
import type { IncidentStatus, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { assignmentActionSchema, incidentSchema } from '../lib/validation.js';
import { assessWithService } from '../services/ai.js';
import { createInAppNotification, notifyRole } from '../services/notifications.js';
import { emitToAll, emitToIncident, emitToRole, emitToUser } from '../services/socket.js';
import { writeAudit } from '../services/audit.js';

const router = Router();

const asQueryString = (value: unknown) => {
  if (Array.isArray(value)) return String(value[0] ?? '');
  if (typeof value === 'string') return value;
  return value == null ? '' : String(value);
};

const incidentInclude = {
  updates: true,
  assignments: true,
  dispatches: true,
  alerts: true,
  aiAssessments: true,
  mediaUploads: true,
} satisfies Prisma.IncidentInclude;

const responderVisible = async (incidentId: string, userId: string) => {
  const [assignment, dispatch] = await Promise.all([
    prisma.incidentAssignment.findFirst({ where: { incidentId, responderId: userId }, select: { id: true } }),
    prisma.dispatch.findFirst({ where: { incidentId, assignedToUserId: userId }, select: { id: true } }),
  ]);
  return Boolean(assignment || dispatch);
};

const mapResponderStatus = (status: string): IncidentStatus => {
  switch (status) {
    case 'ACCEPTED':
      return 'DISPATCHED';
    case 'EN_ROUTE':
      return 'EN_ROUTE';
    case 'ARRIVED':
      return 'ON_SCENE';
    case 'IN_PROGRESS':
      return 'RESOLVING';
    case 'RESOLVED':
      return 'RESOLVED';
    default:
      return 'DISPATCHED';
  }
};

router.get('/', requireAuth, async (req, res) => {
  const page = Number(asQueryString(req.query.page) || '1');
  const limit = Math.min(100, Number(asQueryString(req.query.limit) || '20'));
  const search = asQueryString(req.query.search);
  const status = asQueryString(req.query.status) as IncidentStatus | '';
  const severity = asQueryString(req.query.severity);

  const skip = (page - 1) * limit;
  const conditions: Prisma.IncidentWhereInput[] = [];
  if (req.user!.role === 'CITIZEN') {
    conditions.push({ reportedById: req.user!.id });
  } else if (req.user!.role === 'RESPONDER') {
    conditions.push({
      OR: [
        { assignments: { some: { responderId: req.user!.id } } },
        { dispatches: { some: { assignedToUserId: req.user!.id } } },
      ],
    });
  } else if (req.user!.role === 'HOSPITAL') {
    conditions.push({
      OR: [
        { dispatches: { some: { assignedToUserId: req.user!.id } } },
        { type: 'MEDICAL' },
        { severity: { in: ['HIGH', 'CRITICAL'] } },
      ],
    });
  }
  if (status) conditions.push({ status });
  if (severity) conditions.push({ severity: severity as Prisma.EnumIncidentSeverityFilter });
  if (search) {
    conditions.push({
      OR: [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { locationName: { contains: search, mode: 'insensitive' } },
        { incidentNumber: { contains: search, mode: 'insensitive' } },
      ],
    });
  }
  const where: Prisma.IncidentWhereInput = conditions.length ? { AND: conditions } : {};

  const [incidents, total] = await Promise.all([
    prisma.incident.findMany({
      where,
      include: incidentInclude,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.incident.count({ where }),
  ]);

  res.json({ incidents, total, page, limit });
});

router.get('/:id', requireAuth, async (req, res) => {
  const incidentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const incident = await prisma.incident.findUnique({
    where: { id: incidentId },
    include: incidentInclude,
  });

  if (!incident || (req.user!.role === 'CITIZEN' && incident.reportedById !== req.user!.id)) {
    return res.status(404).json({ message: 'Incident not found.' });
  }
  if (req.user!.role === 'RESPONDER' && !(await responderVisible(incidentId, req.user!.id))) {
    return res.status(404).json({ message: 'Incident not found.' });
  }

  res.json({ incident });
});

router.post('/', requireAuth, requireRoles('CITIZEN', 'DISPATCHER', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY'), async (req, res) => {
  const parsed = incidentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid incident payload.', issues: parsed.error.flatten() });

  const data = parsed.data;
  const recent = await prisma.incident.findMany({
    where: { createdAt: { gte: new Date(Date.now() - 6 * 60 * 60 * 1000) } },
    select: { id: true, description: true, latitude: true, longitude: true, createdAt: true },
    take: 50,
  });

  const classification = await assessWithService(
    {
      type: data.type,
      description: data.description,
      locationName: data.locationName,
      latitude: data.latitude,
      longitude: data.longitude,
      peopleAffected: data.numberPeopleAffected,
      injuries: data.injuries,
      hazards: data.hazards,
    },
    recent,
  );

  const incident = await prisma.incident.create({
    data: {
      incidentNumber: `RQ-${Date.now().toString().slice(-8)}`,
      title: data.title,
      description: data.description,
      type: classification.classification.type,
      severity: classification.severity.severity,
      status: 'TRIAGE_COMPLETE',
      locationName: data.locationName ?? 'Unknown',
      latitude: data.latitude ?? 0,
      longitude: data.longitude ?? 0,
      priorityScore: classification.severity.score,
      estimatedResponseTime: classification.severity.severity === 'CRITICAL' ? 5 : 12,
      createdById: req.user!.id,
      reportedById: req.user!.id,
    },
    include: incidentInclude,
  });

  await prisma.aIAssessment.create({
    data: {
      incidentId: incident.id,
      assessmentType: 'triage',
      model: String(classification.provider ?? 'demo-ai'),
      confidence: classification.classification.confidence,
      score: classification.severity.score,
      result: classification,
      requiresHumanConfirmation: classification.severity.requiresHumanConfirmation,
    },
  });

  await prisma.incidentUpdate.create({
    data: {
      incidentId: incident.id,
      authorName: `${req.user!.firstName} ${req.user!.lastName}`,
      content: `Incident received. AI triage: ${classification.severity.severity.toLowerCase()} severity. ${classification.duplicate.duplicate ? classification.duplicate.message : 'No duplicate detected.'} Dispatcher confirmation required before dispatch.`,
      status: 'TRIAGE_COMPLETE',
    },
  });

  if (data.mediaIds?.length) {
    await prisma.fileUpload.updateMany({
      where: { id: { in: data.mediaIds }, uploadedById: req.user!.id },
      data: { incidentId: incident.id },
    });
  }

  await createInAppNotification(req.user!.id, 'Incident submitted', `Incident ${incident.incidentNumber} was created and triaged.`, incident.id, { severity: classification.severity.severity });
  await notifyRole('DISPATCHER', 'New incident requires review', `${incident.incidentNumber}: ${incident.title}`, incident.id, { requiresHumanConfirmation: true });
  await writeAudit({ userId: req.user!.id, action: 'INCIDENT_CREATE', entityType: 'Incident', entityId: incident.id, details: { incidentNumber: incident.incidentNumber } });

  const hydrated = await prisma.incident.findUnique({ where: { id: incident.id }, include: incidentInclude });
  emitToAll('incident:created', hydrated);
  emitToRole('DISPATCHER', 'incident:created', hydrated);

  res.status(201).json({ incident: hydrated, ai: classification });
});

router.patch('/:id/dispatch', requireAuth, requireRoles('DISPATCHER', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY'), async (req, res) => {
  const dispatchSchema = z.object({
    resourceType: z.string(),
    resourceId: z.string().optional(),
    responderId: z.string().optional(),
    etaMinutes: z.number().optional(),
  });

  const incidentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = dispatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid dispatch payload.' });

  const incident = await prisma.incident.update({
    where: { id: incidentId },
    data: { status: 'DISPATCHED' },
    include: incidentInclude,
  });

  const dispatch = await prisma.dispatch.create({
    data: {
      incidentId,
      dispatchType: 'manual',
      resourceType: parsed.data.resourceType,
      resourceId: parsed.data.resourceId ?? null,
      assignedToUserId: parsed.data.responderId ?? null,
      status: 'pending',
      etaMinutes: parsed.data.etaMinutes ?? incident.estimatedResponseTime ?? 7,
    },
  });

  const assignment = await prisma.incidentAssignment.create({
    data: {
      incidentId,
      responderId: parsed.data.responderId ?? null,
      resourceType: parsed.data.resourceType,
      resourceId: parsed.data.resourceId ?? null,
      assignedById: req.user!.id,
      status: 'assigned',
    },
  });

  if (parsed.data.resourceId) {
    await prisma.resource.update({ where: { id: parsed.data.resourceId }, data: { status: 'EN_ROUTE' } }).catch(() => undefined);
  }

  await prisma.incidentUpdate.create({
    data: {
      incidentId,
      authorName: `${req.user!.firstName} ${req.user!.lastName}`,
      content: `Dispatcher assigned ${parsed.data.resourceType}${parsed.data.responderId ? ' to a responder' : ''}. Human-confirmed dispatch.`,
      status: 'DISPATCHED',
    },
  });

  if (parsed.data.responderId) {
    await createInAppNotification(parsed.data.responderId, 'New assignment', `You were assigned to ${incident.incidentNumber}.`, incident.id);
    emitToUser(parsed.data.responderId, 'assignment:updated', { incident, assignment, dispatch });
  }

  await writeAudit({ userId: req.user!.id, action: 'DISPATCH', entityType: 'Incident', entityId: incidentId, details: parsed.data });
  emitToAll('dispatch:updated', { incident, dispatch, assignment });
  emitToIncident(incidentId, 'dispatch:updated', { incident, dispatch, assignment });
  res.json({ incident, dispatch, assignment });
});

router.patch('/:id/assignment', requireAuth, requireRoles('RESPONDER'), async (req, res) => {
  const incidentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = assignmentActionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid assignment action.' });
  if (!(await responderVisible(incidentId, req.user!.id))) return res.status(404).json({ message: 'Incident not found.' });

  const assignment = await prisma.incidentAssignment.findFirst({
    where: { incidentId, responderId: req.user!.id },
    orderBy: { createdAt: 'desc' },
  });
  if (!assignment) return res.status(404).json({ message: 'Assignment not found.' });

  let nextAssignmentStatus = assignment.status;
  let nextIncidentStatus: IncidentStatus | undefined;
  if (parsed.data.action === 'accept') {
    nextAssignmentStatus = 'accepted';
    nextIncidentStatus = 'DISPATCHED';
  } else if (parsed.data.action === 'reject') {
    nextAssignmentStatus = 'rejected';
  } else if (parsed.data.status) {
    nextAssignmentStatus = parsed.data.status.toLowerCase();
    nextIncidentStatus = mapResponderStatus(parsed.data.status);
  }

  const updatedAssignment = await prisma.incidentAssignment.update({
    where: { id: assignment.id },
    data: { status: nextAssignmentStatus },
  });

  let incident = await prisma.incident.findUnique({ where: { id: incidentId }, include: incidentInclude });
  if (nextIncidentStatus) {
    incident = await prisma.incident.update({
      where: { id: incidentId },
      data: { status: nextIncidentStatus, closedAt: nextIncidentStatus === 'RESOLVED' ? new Date() : undefined },
      include: incidentInclude,
    });
  }

  const note = parsed.data.note
    ?? (parsed.data.action === 'accept'
      ? 'Responder accepted the assignment.'
      : parsed.data.action === 'reject'
        ? 'Responder declined the assignment.'
        : `Responder updated status to ${nextAssignmentStatus}.`);

  await prisma.incidentUpdate.create({
    data: {
      incidentId,
      authorName: `${req.user!.firstName} ${req.user!.lastName}`,
      content: note,
      status: nextIncidentStatus,
    },
  });

  emitToAll('incident:status', { incident, assignment: updatedAssignment });
  emitToRole('DISPATCHER', 'assignment:updated', { incident, assignment: updatedAssignment });
  res.json({ incident, assignment: updatedAssignment });
});

router.post('/:id/notes', requireAuth, requireRoles('RESPONDER', 'DISPATCHER', 'ADMINISTRATOR', 'HOSPITAL'), async (req, res) => {
  const incidentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const content = String(req.body?.content ?? '').trim();
  if (content.length < 2) return res.status(400).json({ message: 'Note content is required.' });
  if (req.user!.role === 'RESPONDER' && !(await responderVisible(incidentId, req.user!.id))) {
    return res.status(404).json({ message: 'Incident not found.' });
  }

  const update = await prisma.incidentUpdate.create({
    data: {
      incidentId,
      authorName: `${req.user!.firstName} ${req.user!.lastName}`,
      content,
    },
  });
  emitToIncident(incidentId, 'incident:note', update);
  emitToAll('incident:note', { incidentId, update });
  res.status(201).json({ update });
});

router.patch('/:id/status', requireAuth, requireRoles('RESPONDER', 'DISPATCHER', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY'), async (req, res) => {
  const schema = z.object({ status: z.enum(['RECEIVED', 'TRIAGE_COMPLETE', 'DISPATCHED', 'EN_ROUTE', 'ON_SCENE', 'RESOLVING', 'RESOLVED', 'CLOSED']) });
  const incidentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid status update.' });

  if (req.user!.role === 'RESPONDER' && !(await responderVisible(incidentId, req.user!.id))) {
    return res.status(404).json({ message: 'Incident not found.' });
  }

  const incident = await prisma.incident.update({
    where: { id: incidentId },
    data: { status: parsed.data.status, closedAt: parsed.data.status === 'RESOLVED' || parsed.data.status === 'CLOSED' ? new Date() : undefined },
    include: incidentInclude,
  });
  await prisma.incidentUpdate.create({
    data: {
      incidentId,
      authorName: `${req.user!.firstName} ${req.user!.lastName}`,
      content: `Status updated to ${parsed.data.status.replaceAll('_', ' ').toLowerCase()}.`,
      status: parsed.data.status,
    },
  });
  await writeAudit({ userId: req.user!.id, action: 'INCIDENT_UPDATE', entityType: 'Incident', entityId: incidentId, newState: { status: parsed.data.status } });
  emitToAll('incident:status', { incident });
  res.json({ incident });
});

export default router;
