export interface AuthUser {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

interface AuthResponse {
  user: AuthUser;
  access_token?: string;
  message?: string;
}

const TOKEN_STORAGE_KEY = 'interviewace_access_token';

export function getStoredAccessToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAccessToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getStoredAccessToken();
  if (!token) return { ...extra };
  return {
    ...extra,
    Authorization: `Bearer ${token}`,
  };
}

async function parseErrorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return data.detail;
    }
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error;
    }
  } catch {
    // ignore parse failure
  }
  return fallback;
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const res = await fetch('/api/auth/me', {
    method: 'GET',
    headers: authHeaders(),
    credentials: 'include',
  });
  if (!res.ok) {
    if (res.status === 401) {
      setStoredAccessToken(null);
    }
    return null;
  }
  return res.json();
}

export async function registerUser(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorDetail(res, 'Registration failed. Please check your inputs.'));
  }
  const data: AuthResponse = await res.json();
  if (data.access_token) {
    setStoredAccessToken(data.access_token);
  }
  return data;
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorDetail(res, 'Invalid email or password.'));
  }
  const data: AuthResponse = await res.json();
  if (data.access_token) {
    setStoredAccessToken(data.access_token);
  }
  return data;
}

export async function logoutUser(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
    });
  } finally {
    setStoredAccessToken(null);
  }
}

export async function deleteMyAccount(): Promise<void> {
  const res = await fetch('/api/auth/me', {
    method: 'DELETE',
    headers: authHeaders(),
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(await parseErrorDetail(res, 'Could not delete account.'));
  }
  setStoredAccessToken(null);
}
