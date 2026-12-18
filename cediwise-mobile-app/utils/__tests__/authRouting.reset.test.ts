const dispatch = jest.fn();
const isReady = jest.fn();
const dismissAll = jest.fn();
const replace = jest.fn();

jest.mock('expo-router', () => ({ router: { dismissAll, replace } }));
jest.mock('@/constants/analyticsEvents', () => ({ ANALYTICS_EVENTS: {} }));
jest.mock('@/utils/analytics/posthogClientRef', () => ({ getPostHogOptional: () => null }));
jest.mock('@/services/notifications', () => ({}));
jest.mock('../logger', () => ({ log: { warn: jest.fn() } }));
jest.mock('../namePrompt', () => ({}));
jest.mock('../profileVitals', () => ({}));

import { resetNavigationToAuth } from '../authRouting';

describe('resetNavigationToAuth', () => {
  beforeEach(() => { jest.clearAllMocks(); isReady.mockReturnValue(true); });

  it('replaces the root history with the auth route after logout', () => {
    resetNavigationToAuth({ isReady, dispatch } as never);
    expect(dispatch).toHaveBeenCalledWith({ type: 'RESET', payload: { index: 0, routes: [{ name: 'auth/index' }] } });
    expect(replace).not.toHaveBeenCalled();
  });

  it('falls back to the public router when navigation is not ready', () => {
    isReady.mockReturnValue(false);
    resetNavigationToAuth({ isReady, dispatch } as never);
    expect(dismissAll).toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/auth');
  });
});
