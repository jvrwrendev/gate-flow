import type { AuthSession, LoginPayload, RegisterPayload, User } from '@/src/types';

function makeUser(payload: { id: string; email: string; name: string; phone: string; unit?: string }): User {
  return {
    id: payload.id,
    email: payload.email,
    name: payload.name,
    phone: payload.phone,
    unit: payload.unit,
    role: 'Mobile User',
    notificationPrefs: {
      approvals: true,
      entryExit: true,
      security: true,
      visitorUpdates: true,
      emailDigest: false,
    },
  };
}

export async function login(payload: LoginPayload): Promise<AuthSession> {
  // Mobile auth backend is not connected yet. Do not use mock/demo accounts.
  throw new Error('Sign-in is not available yet. Connect the mobile app to an authentication service.');
}

export async function register(_payload: RegisterPayload): Promise<AuthSession> {
  throw new Error('Registration is not available yet. Connect the mobile app to an authentication service.');
}

export async function forgotPassword(_email: string): Promise<void> {
  throw new Error('Password reset is not available yet. Connect the mobile app to an authentication service.');
}

export async function updateUser(
  userId: string,
  updates: Partial<Pick<User, 'name' | 'phone' | 'unit' | 'notificationPrefs'>>
): Promise<User> {
  // Local profile update placeholder (no mock seed data).
  return makeUser({
    id: userId,
    email: '',
    name: updates.name ?? '',
    phone: updates.phone ?? '',
    unit: updates.unit,
  });
}
