import { useEffect, useRef } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import AppLayout from "./AppLayout";
import AskPage from "./AskPage";
import ForgotPasswordPage from "./ForgotPasswordPage";
import LoginPage from "./LoginPage";
import ResetPasswordPage from "./ResetPasswordPage";
import RequireAuth from "./RequireAuth";
import QueryHistoryPage from "./QueryHistoryPage";
import UsersPage from "./UsersPage";

function FocusHeadingOnRouteChange() {
  const { pathname } = useLocation();
  const previousPathname = useRef(pathname);

  useEffect(() => {
    if (previousPathname.current === pathname) {
      return;
    }
    previousPathname.current = pathname;
    const heading = document.querySelector("main h1");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus();
    }
  }, [pathname]);

  return null;
}

export default function App() {
  return (
    <>
      <FocusHeadingOnRouteChange />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route path="/" element={<AskPage />} />
          <Route path="/history" element={<QueryHistoryPage />} />
          <Route path="/admin/users" element={<UsersPage key="users" />} />
          <Route
            path="/admin/requests"
            element={<UsersPage key="requests" pendingOnly />}
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
