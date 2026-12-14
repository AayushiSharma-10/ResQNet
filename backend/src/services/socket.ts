import type { Server as SocketIOServer, Socket } from 'socket.io';
import { verifyToken } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';

export let io: SocketIOServer | null = null;

const locationRoles = new Set(['DISPATCHER', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY']);

export const setSocketServer = (socketServer: SocketIOServer) => {
  io = socketServer;

  io.use(async (socket, next) => {
    try {
      const token = String(socket.handshake.auth?.token ?? socket.handshake.query?.token ?? '').replace('Bearer ', '');
      if (!token) return next(new Error('Unauthorized'));
      const payload = verifyToken(token);
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, role: true, firstName: true, lastName: true },
      });
      if (!user) return next(new Error('Unauthorized'));
      socket.data.user = user;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as { id: string; role: string };
    socket.join(`user:${user.id}`);
    socket.join(`role:${user.role}`);

    socket.on('join-incident', (incidentId: string) => {
      if (typeof incidentId !== 'string' || incidentId.length < 8) return;
      void (async () => {
        const incident = await prisma.incident.findUnique({
          where: { id: incidentId },
          select: {
            reportedById: true,
            assignments: { where: { responderId: user.id }, select: { id: true } },
            dispatches: { where: { assignedToUserId: user.id }, select: { id: true } },
          },
        });
        if (!incident) return;
        const isOperationsRole = ['DISPATCHER', 'ADMINISTRATOR', 'EMERGENCY_AUTHORITY', 'HOSPITAL'].includes(user.role);
        const isCitizenOwner = user.role === 'CITIZEN' && incident.reportedById === user.id;
        const isAssignedResponder = user.role === 'RESPONDER'
          && (incident.assignments.length > 0 || incident.dispatches.length > 0);
        if (isOperationsRole || isCitizenOwner || isAssignedResponder) {
          socket.join(`incident:${incidentId}`);
        }
      })();
    });

    socket.on('responder:location', async (payload: { latitude: number; longitude: number; incidentId?: string }) => {
      if (user.role !== 'RESPONDER') return;
      const latitude = Number(payload?.latitude);
      const longitude = Number(payload?.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

      if (payload.incidentId) {
        const [assignment, dispatch] = await Promise.all([
          prisma.incidentAssignment.findFirst({
            where: { incidentId: payload.incidentId, responderId: user.id },
            select: { id: true },
          }),
          prisma.dispatch.findFirst({
            where: { incidentId: payload.incidentId, assignedToUserId: user.id },
            select: { id: true },
          }),
        ]);
        if (!assignment && !dispatch) return;
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { lastKnownLocationLat: latitude, lastKnownLocationLng: longitude },
      });
      await prisma.responderProfile.updateMany({
        where: { userId: user.id },
        data: { currentLat: latitude, currentLng: longitude },
      });

      const locationPayload = {
        responderId: user.id,
        latitude,
        longitude,
        incidentId: payload.incidentId ?? null,
        timestamp: new Date().toISOString(),
      };

      io?.to('role:DISPATCHER').to('role:ADMINISTRATOR').to('role:EMERGENCY_AUTHORITY').emit('responder:location', locationPayload);
      if (payload.incidentId) {
        io?.to(`incident:${payload.incidentId}`).emit('responder:location', locationPayload);
      }
    });
  });
};

export const emitToAll = (event: string, payload: unknown) => {
  io?.emit(event, payload);
};

export const emitToUser = (userId: string, event: string, payload: unknown) => {
  io?.to(`user:${userId}`).emit(event, payload);
};

export const emitToRole = (role: string, event: string, payload: unknown) => {
  io?.to(`role:${role}`).emit(event, payload);
};

export const emitToIncident = (incidentId: string, event: string, payload: unknown) => {
  io?.to(`incident:${incidentId}`).emit(event, payload);
};

export const canSeeLiveLocations = (role: string) => locationRoles.has(role);
