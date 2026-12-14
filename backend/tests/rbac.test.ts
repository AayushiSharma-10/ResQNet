import { describe, expect, it } from 'vitest';
import { requireRoles } from '../src/middleware/auth.js';
import type { Request, Response } from 'express';

describe('Role-based access', () => {
  it('rejects a citizen from dispatcher-only routes', () => {
    const middleware = requireRoles('DISPATCHER', 'ADMINISTRATOR');
    let statusCode = 200;
    let body: unknown;
    const req = { user: { id: '1', role: 'CITIZEN' } } as unknown as Request;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
    } as unknown as Response;
    let nextCalled = false;
    middleware(req, res, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(false);
    expect(statusCode).toBe(403);
    expect(body).toEqual({ message: 'Forbidden: insufficient permissions.' });
  });

  it('allows a dispatcher through', () => {
    const middleware = requireRoles('DISPATCHER', 'ADMINISTRATOR');
    const req = { user: { id: '1', role: 'DISPATCHER' } } as unknown as Request;
    const res = {} as Response;
    let nextCalled = false;
    middleware(req, res, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
  });
});
