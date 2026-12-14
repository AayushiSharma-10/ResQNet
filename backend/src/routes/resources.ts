import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { emitToAll } from '../services/socket.js';
import { writeAudit } from '../services/audit.js';

const router = Router();

const resourceSchema = z.object({
  resourceType: z.string().min(2),
  name: z.string().min(2),
  status: z.enum(['AVAILABLE', 'EN_ROUTE', 'ON_SCENE', 'TRANSPORTING', 'MAINTENANCE', 'OFFLINE']).optional(),
  capacity: z.number().int().min(0).optional(),
  locationName: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

router.get('/', requireAuth, async (_req, res) => {
  const resources = await prisma.resource.findMany({ orderBy: { updatedAt: 'desc' } });
  res.json({ resources });
});

router.post('/', requireAuth, requireRoles('DISPATCHER', 'ADMINISTRATOR'), async (req, res) => {
  const parsed = resourceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid resource payload.' });
  const resource = await prisma.resource.create({
    data: {
      resourceType: parsed.data.resourceType,
      name: parsed.data.name,
      status: parsed.data.status ?? 'AVAILABLE',
      capacity: parsed.data.capacity ?? 1,
      locationName: parsed.data.locationName,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      availability: parsed.data.status !== 'OFFLINE',
    },
  });
  await writeAudit({ userId: req.user!.id, action: 'RESOURCE_ASSIGN', entityType: 'Resource', entityId: resource.id });
  emitToAll('resource:updated', resource);
  res.status(201).json({ resource });
});

router.patch('/:id', requireAuth, requireRoles('DISPATCHER', 'ADMINISTRATOR', 'RESPONDER'), async (req, res) => {
  const parsed = resourceSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid resource update.' });
  const resourceId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const resource = await prisma.resource.update({
    where: { id: resourceId },
    data: {
      ...parsed.data,
      availability: parsed.data.status ? parsed.data.status !== 'OFFLINE' && parsed.data.status !== 'MAINTENANCE' : undefined,
    },
  });
  emitToAll('resource:updated', resource);
  res.json({ resource });
});

export default router;
