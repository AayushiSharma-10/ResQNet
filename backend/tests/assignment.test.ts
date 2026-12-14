import { describe, expect, it } from 'vitest';

const mapResponderStatus = (status: string) => {
  switch (status) {
    case 'ACCEPTED':
      return 'DISPATCHED';
    case 'EN_ROUTE':
      return 'EN_ROUTE';
    case 'ARRIVED':
      return 'ON_SCENE';
    case 'IN_PROGRESS':
      return 'RESOLVING';
    case 'RESOLVED':
      return 'RESOLVED';
    default:
      return 'DISPATCHED';
  }
};

describe('Responder assignment status mapping', () => {
  it('maps field status values onto incident statuses', () => {
    expect(mapResponderStatus('EN_ROUTE')).toBe('EN_ROUTE');
    expect(mapResponderStatus('ARRIVED')).toBe('ON_SCENE');
    expect(mapResponderStatus('IN_PROGRESS')).toBe('RESOLVING');
    expect(mapResponderStatus('RESOLVED')).toBe('RESOLVED');
  });
});
