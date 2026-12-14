import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { locationSchema } from '../lib/validation.js';
import { emitToRole } from '../services/socket.js';

const router = Router();

router.get('/', requireAuth, requireRoles('DISPATCHER', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY', 'RESPONDER'), async (req, res) => {
  const responders = await prisma.user.findMany({
    where: { role: 'RESPONDER' },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      status: true,
      lastKnownLocationLat: true,
      lastKnownLocationLng: true,
      responderProfile: true,
    },
  });

  const sanitized = req.user!.role === 'RESPONDER'
    ? responders.map((responder) => ({
        ...responder,
        lastKnownLocationLat: responder.id === req.user!.id ? responder.lastKnownLocationLat : null,
        lastKnownLocationLng: responder.id === req.user!.id ? responder.lastKnownLocationLng : null,
      }))
    : responders;

  res.json({ responders: sanitized });
});

router.patch('/me', requireAuth, requireRoles('RESPONDER'), async (req, res) => {
  const schema = z.object({
    isAvailable: z.boolean().optional(),
    specialty: z.string().optional(),
    unitNumber: z.string().optional(),
    teamName: z.string().optional(),
    vehicleId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid responder profile.' });

  const profile = await prisma.responderProfile.upsert({
    where: { userId: req.user!.id },
    update: parsed.data,
    create: { userId: req.user!.id, ...parsed.data },
  });
  res.json({ profile });
});

router.patch('/me/location', requireAuth, requireRoles('RESPONDER'), async (req, res) => {
  const parsed = locationSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid location payload.' });

  await prisma.user.update({
    where: { id: req.user!.id },
    data: { lastKnownLocationLat: parsed.data.latitude, lastKnownLocationLng: parsed.data.longitude },
  });
  const profile = await prisma.responderProfile.upsert({
    where: { userId: req.user!.id },
    update: { currentLat: parsed.data.latitude, currentLng: parsed.data.longitude },
    create: { userId: req.user!.id, currentLat: parsed.data.latitude, currentLng: parsed.data.longitude },
  });

  const payload = {
    responderId: req.user!.id,
    latitude: parsed.data.latitude,
    longitude: parsed.data.longitude,
    incidentId: parsed.data.incidentId ?? null,
    timestamp: new Date().toISOString(),
  };
  emitToRole('DISPATCHER', 'responder:location', payload);
  emitToRole('ADMINISTRATOR', 'responder:location', payload);
  emitToRole('EMERGENCY_AUTHORITY', 'responder:location', payload);
  res.json({ location: payload, profile });
});

export default router;
