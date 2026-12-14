import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { emitToAll } from '../services/socket.js';
import { notifyRole } from '../services/notifications.js';

const router = Router();

router.get('/', requireAuth, async (_req, res) => {
  const hospitals = await prisma.hospitalProfile.findMany({
    orderBy: { createdAt: 'desc' },
    include: { capacityLogs: { orderBy: { timestamp: 'desc' }, take: 5 } },
  });
  res.json({ hospitals });
});

router.get('/me', requireAuth, requireRoles('HOSPITAL'), async (req, res) => {
  const hospital = await prisma.hospitalProfile.findUnique({
    where: { userId: req.user!.id },
    include: { capacityLogs: { orderBy: { timestamp: 'desc' }, take: 20 } },
  });
  res.json({ hospital });
});

router.post('/', requireAuth, requireRoles('HOSPITAL', 'ADMINISTRATOR'), async (req, res) => {
  const schema = z.object({
    facilityName: z.string().min(2),
    region: z.string().optional(),
    emergencyBeds: z.number().int().min(0).optional(),
    icuBeds: z.number().int().min(0).optional(),
    totalCapacity: z.number().int().min(0).optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid hospital payload.' });

  const profile = await prisma.hospitalProfile.upsert({
    where: { userId: req.user!.id },
    update: parsed.data,
    create: { userId: req.user!.id, ...parsed.data, facilityName: parsed.data.facilityName },
  });
  res.status(201).json({ profile });
});

router.patch('/me/capacity', requireAuth, requireRoles('HOSPITAL', 'ADMINISTRATOR'), async (req, res) => {
  const schema = z.object({
    emergencyBeds: z.number().int().min(0),
    icuBeds: z.number().int().min(0),
    totalCapacity: z.number().int().min(0).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid capacity payload.' });

  const hospital = await prisma.hospitalProfile.findUnique({ where: { userId: req.user!.id } });
  if (!hospital) return res.status(404).json({ message: 'Hospital profile not found.' });

  const updated = await prisma.hospitalProfile.update({
    where: { id: hospital.id },
    data: {
      emergencyBeds: parsed.data.emergencyBeds,
      icuBeds: parsed.data.icuBeds,
      totalCapacity: parsed.data.totalCapacity ?? hospital.totalCapacity,
    },
  });
  await prisma.hospitalCapacityLog.create({
    data: {
      hospitalId: hospital.id,
      emergencyBeds: updated.emergencyBeds,
      icuBeds: updated.icuBeds,
      totalCapacity: updated.totalCapacity,
    },
  });
  emitToAll('hospital:capacity', updated);
  await notifyRole('DISPATCHER', 'Hospital capacity updated', `${updated.facilityName} now has ${updated.emergencyBeds} emergency beds.`);
  res.json({ hospital: updated });
});

export default router;
