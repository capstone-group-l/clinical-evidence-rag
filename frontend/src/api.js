const API_URL = import.meta.env.VITE_API_URL;

/* This function sends a question to the backend API and returns the response. */
export async function askQuestion(
  question,
  accessToken,
  medicalDisclaimerAccepted,
) {
  const response = await fetch(`${API_URL}/v1/query`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      question,
      medical_disclaimer_accepted: medicalDisclaimerAccepted,
    }),
  });
  if (!response.ok) {
    throw new Error(`Server responded with ${response.status}`);
  }
  return response.json();
}

export async function getQueryHistory(accessToken) {
  const response = await fetch(`${API_URL}/v1/queries`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!response.ok) {
    throw new Error(`Server responded with ${response.status}`);
  }
  return response.json();
}

export async function isPipelineReady() {
  const response = await fetch(`${API_URL}/v1/ready`);
  return response.ok;
}

export async function getMe(accessToken) {
  const response = await fetch(`${API_URL}/v1/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (response.status === 403) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.detail || "Forbidden");
    error.status = 403;
    error.detail = body.detail;
    throw error;
  }
  if (!response.ok) {
    return null;
  }
  return response.json();
}

export async function getUsers(accessToken, page, status) {
  const params = new URLSearchParams({ page });
  if (status) {
    params.set("status", status);
  }
  const response = await fetch(`${API_URL}/v1/admin/users?${params}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!response.ok) {
    throw new Error(`Server responded with ${response.status}`);
  }
  return response.json();
}

async function updateUser(accessToken, userId, action) {
  const response = await fetch(
    `${API_URL}/v1/admin/users/${userId}/${action}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
  if (!response.ok) {
    throw new Error(`Server responded with ${response.status}`);
  }
  return response.json();
}

export function approveUser(accessToken, userId) {
  return updateUser(accessToken, userId, "approve");
}

export function rejectUser(accessToken, userId) {
  return updateUser(accessToken, userId, "reject");
}
