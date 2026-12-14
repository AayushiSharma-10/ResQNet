import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { emitToAll, emitToRole, emitToUser } from './socket.js';
import { env } from '../config/env.js';

export const createInAppNotification = async (
  userId: string | null,
  title: string,
  message: string,
  incidentId?: string | null,
  metadata?: Record<string, unknown>,
) => {
  const notification = await prisma.notification.create({
    data: {
      userId: userId ?? null,
      incidentId: incidentId ?? null,
      title,
      message,
      channel: 'IN_APP',
      status: 'SENT',
      metadata: (metadata ?? {}) as Prisma.InputJsonValue,
    },
  });

  if (userId) emitToUser(userId, 'notification:new', notification);
  else emitToAll('notification:new', notification);

  if (userId) {
    const tokens = await prisma.deviceToken.findMany({ where: { userId } });
    await Promise.all(tokens.map((device) => sendPush(device.token, message, title)));
  }

  return notification;
};

export const notifyRole = async (role: 'DISPATCHER' | 'ADMINISTRATOR' | 'EMERGENCY_AUTHORITY' | 'RESPONDER' | 'HOSPITAL' | 'CITIZEN', title: string, message: string, incidentId?: string | null, metadata?: Record<string, unknown>) => {
  const users = await prisma.user.findMany({ where: { role, status: 'ACTIVE' }, select: { id: true } });
  emitToRole(role, 'notification:new', { title, message, incidentId });
  await Promise.all(users.map((user) => createInAppNotification(user.id, title, message, incidentId, metadata)));
};

export const sendEmail = async (_email: string, _subject: string, _body: string) => ({ sent: true, provider: 'demo' });
export const sendSMS = async (_phone: string, _body: string) => ({ sent: true, provider: 'demo' });

export const sendPush = async (token: string, body: string, title = 'ResQNet') => {
  if (!token) return { sent: false, provider: 'none' };
  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
      },
      body: JSON.stringify({ to: token, title, body, sound: 'default' }),
    });
    return { sent: response.ok, provider: 'expo' };
  } catch {
    return { sent: false, provider: 'expo' };
  }
};
