import { useCallback, useEffect, useRef, useState } from "react";
import { AuthContext } from "./auth-context";
import { getMe } from "./api";
import { supabase } from "./supabase";

function accessErrorMessage(error) {
  if (error?.detail === "Account pending approval") {
    return "Your account is waiting for admin approval.";
  }
  if (error?.detail === "Account rejected") {
    return "Your access request was rejected.";
  }
  return "Could not verify your account. Please try again.";
}

export function AuthProvider({ children }) {
  const [rawSession, setRawSession] = useState(undefined);
  const [access, setAccess] = useState(null);
  const [accessError, setAccessError] = useState(null);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!newSession) {
        setAccess(null);
      }
      setRawSession(newSession);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const tokenRef = useRef(null);
  useEffect(() => {
    if (rawSession) {
      tokenRef.current = rawSession.access_token;
    } else {
      tokenRef.current = null;
    }
  }, [rawSession]);

  let userId = undefined;
  if (rawSession && rawSession.user) {
    userId = rawSession.user.id;
  }
  useEffect(() => {
    if (!userId) {
      return;
    }
    let cancelled = false;
    getMe(tokenRef.current)
      .then((me) => {
        if (!me) {
          throw new Error("No profile");
        }
        if (cancelled) {
          return;
        }
        setAccessError(null);
        setAccess({ userId, role: me.role });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setAccessError(accessErrorMessage(error));
        setAccess({ userId, role: null });
        supabase.auth.signOut();
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  let checked = false;
  if (userId && access && access.userId === userId) {
    checked = true;
  }

  let role = null;
  if (checked) {
    role = access.role;
  }

  let session = null;
  if (role) {
    session = rawSession;
  }

  let loading = false;
  if (rawSession === undefined) {
    loading = true;
  } else if (userId && !checked) {
    loading = true;
  }

  const clearAccessError = useCallback(() => setAccessError(null), []);

  const value = { session, loading, role, accessError, clearAccessError };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
