import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

const router = Router();

router.get('/summary', requireAuth, requireRoles('DISPATCHER', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY'), async (_req, res) => {
  const [totalIncidents, criticalIncidents, activeAlerts, resources, responseAvg, openIncidents, resolvedIncidents, byType, byStatus] = await Promise.all([
    prisma.incident.count(),
    prisma.incident.count({ where: { severity: 'CRITICAL' } }),
    prisma.alert.count({ where: { isActive: true } }),
    prisma.resource.count(),
    prisma.incident.aggregate({ _avg: { priorityScore: true } }),
    prisma.incident.count({ where: { status: { notIn: ['RESOLVED', 'CLOSED'] } } }),
    prisma.incident.count({ where: { status: { in: ['RESOLVED', 'CLOSED'] } } }),
    prisma.incident.groupBy({ by: ['type'], _count: true }),
    prisma.incident.groupBy({ by: ['status'], _count: true }),
  ]);

  res.json({
    totals: {
      totalIncidents,
      criticalIncidents,
      activeAlerts,
      resources,
      avgPriority: responseAvg._avg.priorityScore ?? 0,
      openIncidents,
      resolvedIncidents,
    },
    byType: byType.map((row) => ({ type: row.type, count: row._count })),
    byStatus: byStatus.map((row) => ({ status: row.status, count: row._count })),
  });
});

export default router;
