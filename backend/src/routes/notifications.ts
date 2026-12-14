import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ notifications, unread: notifications.filter((item) => item.status !== 'READ').length });
});

router.patch('/:id/read', requireAuth, async (req, res) => {
  const notificationId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const existing = await prisma.notification.findFirst({ where: { id: notificationId, userId: req.user!.id } });
  if (!existing) return res.status(404).json({ message: 'Notification not found.' });
  const notification = await prisma.notification.update({
    where: { id: notificationId },
    data: { status: 'READ', readAt: new Date() },
  });
  res.json({ notification });
});

router.post('/read-all', requireAuth, async (req, res) => {
  await prisma.notification.updateMany({
    where: { userId: req.user!.id, status: { not: 'READ' } },
    data: { status: 'READ', readAt: new Date() },
  });
  res.json({ ok: true });
});

export default router;
