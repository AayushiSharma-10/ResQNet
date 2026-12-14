import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/snapshot', requireAuth, async (req, res) => {
  const role = req.user!.role;
  const incidents = await prisma.incident.findMany({
    where:
      role === 'CITIZEN'
        ? { reportedById: req.user!.id }
        : role === 'RESPONDER'
          ? {
              OR: [
                { assignments: { some: { responderId: req.user!.id } } },
                { dispatches: { some: { assignedToUserId: req.user!.id } } },
              ],
            }
          : { status: { notIn: ['CLOSED'] } },
    select: {
      id: true,
      incidentNumber: true,
      title: true,
      type: true,
      severity: true,
      status: true,
      locationName: true,
      latitude: true,
      longitude: true,
      priorityScore: true,
    },
    take: 200,
  });

  const resources = ['DISPATCHER', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY', 'RESPONDER'].includes(role)
    ? await prisma.resource.findMany({
        select: { id: true, name: true, resourceType: true, status: true, latitude: true, longitude: true, locationName: true },
      })
    : [];

  const hospitals = await prisma.hospitalProfile.findMany({
    select: { id: true, facilityName: true, emergencyBeds: true, icuBeds: true, latitude: true, longitude: true },
  });

  const responders = ['DISPATCHER', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY'].includes(role)
    ? await prisma.user.findMany({
        where: { role: 'RESPONDER', lastKnownLocationLat: { not: null } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          lastKnownLocationLat: true,
          lastKnownLocationLng: true,
          responderProfile: { select: { isAvailable: true, unitNumber: true } },
        },
      })
    : [];

  res.json({ incidents, resources, hospitals, responders });
});

export default router;
