export const API_BASE_URL =
  ["8000", "8001"].includes(window.location.port)
    ? "/api/v1"
    : "http://127.0.0.1:8000/api/v1";

export function getToken() {
  return sessionStorage.getItem("pawthy_token");
}

export function getRole() {
  return sessionStorage.getItem("pawthy_role");
}

export async function apiFetch(endpoint, options = {}) {
  const {
    method = "GET",
    body = null,
    auth = true,
    headers = {},
    responseType = "json"
  } = options;

  const requestToken = auth ? getToken() : null;
  const requestRole = getRole();

  const finalHeaders = { ...headers };

  if (body && !(body instanceof FormData)) {
    finalHeaders["Content-Type"] = "application/json";
  }

  if (requestToken) {
    finalHeaders.Authorization = `Bearer ${requestToken}`;
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method,
    headers: finalHeaders,
    body: body
      ? body instanceof FormData
        ? body
        : JSON.stringify(body)
      : null
  });

  if (response.status === 204) return null;

  if (response.ok && responseType === "blob") {
    return await response.blob();
  }

  let data = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (response.status === 401 && auth) {
    if (requestToken === getToken()) {
      [
        "pawthy_token",
        "pawthy_role",
        "pawthy_user",
        "pawthy_owner_id",
        "pawthy_owner_tour_eligible"
      ].forEach(key => sessionStorage.removeItem(key));

      if (requestToken) {
        alert(
          data?.detail === "Token expired."
            ? "Your session has expired. Please sign in again."
            : "Your session is no longer valid. Please sign in again."
        );
      }

      window.location.href =
        requestRole === "VETERINARIAN"
          ? "vet-login.html"
          : "login.html";
    }

    throw data || {
      detail: "Session is no longer valid."
    };
  }

  if (
    response.status === 403 &&
    data?.code === "PASSWORD_CHANGE_REQUIRED"
  ) {
    if (auth && requestToken === getToken()) {
      window.location.href =
        "login.html?forcePasswordChange=1";
    }

    throw data;
  }

  if (!response.ok) {
    throw data || {
      detail: `Request failed (${response.status})`
    };
  }

  return data;
}
