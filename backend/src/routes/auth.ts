import { Router } from 'express';
import { comparePassword, hashPassword, signToken } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { loginSchema, profileSchema, registerSchema } from '../lib/validation.js';
import { writeAudit } from '../services/audit.js';

const router = Router();

const publicUser = (user: { id: string; email: string; role: string; firstName: string; lastName: string; phone?: string | null }) => ({
  id: user.id,
  email: user.email,
  role: user.role,
  firstName: user.firstName,
  lastName: user.lastName,
  phone: user.phone ?? null,
});

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid registration payload.', issues: parsed.error.flatten() });

  const data = parsed.data;
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) return res.status(409).json({ message: 'User already exists.' });

  const passwordHash = await hashPassword(data.password);
  const user = await prisma.user.create({
    data: {
      email: data.email,
      phone: data.phone ?? null,
      passwordHash,
      firstName: data.firstName,
      lastName: data.lastName,
      role: 'CITIZEN',
    },
  });

  await writeAudit({ userId: user.id, action: 'REGISTER', entityType: 'User', entityId: user.id, details: { email: user.email } });
  const token = signToken({ id: user.id, email: user.email, role: user.role, firstName: user.firstName, lastName: user.lastName });
  res.status(201).json({ token, user: publicUser(user) });
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid login payload.' });

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || user.status !== 'ACTIVE') return res.status(401).json({ message: 'Invalid credentials.' });

  const valid = await comparePassword(parsed.data.password, user.passwordHash);
  if (!valid) return res.status(401).json({ message: 'Invalid credentials.' });

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await writeAudit({ userId: user.id, action: 'LOGIN', entityType: 'User', entityId: user.id });

  const token = signToken({ id: user.id, email: user.email, role: user.role, firstName: user.firstName, lastName: user.lastName });
  res.json({ token, user: publicUser(user) });
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: {
      id: true,
      email: true,
      phone: true,
      firstName: true,
      lastName: true,
      role: true,
      status: true,
      mfaEnabled: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
      lastKnownLocationLat: true,
      lastKnownLocationLng: true,
      responderProfile: true,
      hospitalProfile: true,
    },
  });
  res.json({ user });
});

router.patch('/me', requireAuth, async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid profile payload.' });
  const user = await prisma.user.update({
    where: { id: req.user!.id },
    data: parsed.data,
    select: { id: true, email: true, phone: true, firstName: true, lastName: true, role: true },
  });
  res.json({ user });
});

router.post('/logout', requireAuth, async (req, res) => {
  await writeAudit({ userId: req.user!.id, action: 'LOGOUT', entityType: 'User', entityId: req.user!.id });
  res.json({ message: 'Logged out successfully.' });
});

router.post('/device-token', requireAuth, async (req, res) => {
  const token = String(req.body?.token ?? '');
  const platform = String(req.body?.platform ?? 'android');
  if (!token) return res.status(400).json({ message: 'Device token is required.' });
  const device = await prisma.deviceToken.upsert({
    where: { userId_token: { userId: req.user!.id, token } },
    update: { platform },
    create: { userId: req.user!.id, token, platform },
  });
  res.status(201).json({ device: { id: device.id, platform: device.platform } });
});

export default router;
