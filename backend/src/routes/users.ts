import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { hashPassword } from '../lib/auth.js';
import { writeAudit } from '../services/audit.js';

const router = Router();

router.get('/', requireAuth, requireRoles('ADMINISTRATOR'), async (req, res) => {
  const role = typeof req.query.role === 'string' ? req.query.role : undefined;
  const users = await prisma.user.findMany({
    where: role ? { role: role as never } : undefined,
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      role: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      phone: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ users });
});

router.get('/audit', requireAuth, requireRoles('ADMINISTRATOR'), async (_req, res) => {
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  res.json({ logs });
});

router.post('/', requireAuth, requireRoles('ADMINISTRATOR'), async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(8),
    firstName: z.string().min(2),
    lastName: z.string().min(2),
    phone: z.string().optional(),
    role: z.enum(['CITIZEN', 'RESPONDER', 'DISPATCHER', 'HOSPITAL', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid user payload.' });
  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) return res.status(409).json({ message: 'User already exists.' });

  const user = await prisma.user.create({
    data: {
      email: parsed.data.email,
      passwordHash: await hashPassword(parsed.data.password),
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      phone: parsed.data.phone ?? null,
      role: parsed.data.role,
    },
    select: { id: true, email: true, firstName: true, lastName: true, role: true, status: true },
  });
  if (parsed.data.role === 'RESPONDER') {
    await prisma.responderProfile.create({ data: { userId: user.id, isAvailable: true } });
  }
  await writeAudit({ userId: req.user!.id, action: 'AUTH_CHANGE', entityType: 'User', entityId: user.id, details: { createdRole: user.role } });
  res.status(201).json({ user });
});

router.patch('/:id', requireAuth, requireRoles('ADMINISTRATOR'), async (req, res) => {
  const schema = z.object({
    status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
    role: z.enum(['CITIZEN', 'RESPONDER', 'DISPATCHER', 'HOSPITAL', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid user update.' });
  const userId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const user = await prisma.user.update({
    where: { id: userId },
    data: parsed.data,
    select: { id: true, email: true, firstName: true, lastName: true, role: true, status: true },
  });
  await writeAudit({ userId: req.user!.id, action: 'AUTH_CHANGE', entityType: 'User', entityId: user.id, details: parsed.data });
  res.json({ user });
});

export default router;
