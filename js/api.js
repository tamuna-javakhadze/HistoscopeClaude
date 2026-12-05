// Talks to the HistoScope server (server/server.js).

export class ApiError extends Error {
  constructor(message, status, fields = {}, data = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.restart = Boolean(data.restart); // 2FA login expired: go back to the password step
    this.field = data.field;              // which input the error is about
  }
}

export async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Can't reach the server. Is it running? (npm start)", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const offline = res.status === 404 && !data.error; // static hosting without the API
    throw new ApiError(offline ? "Accounts need the HistoScope server. Run it with npm start." : data.error || `Error ${res.status}`,
      res.status, data.fields || {}, data);
  }
  return data;
}

let mePromise;
/** Current user ({ user, quiz } or { user: null }). Cached per page load. */
export function getMe({ refresh = false } = {}) {
  if (!mePromise || refresh) mePromise = api("/me").catch(() => ({ user: null, offline: true }));
  return mePromise;
}

export const logout = () => api("/logout", { method: "POST", body: {} });
