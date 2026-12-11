import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "./auth-context";
import { supabase } from "./supabase";

export default function MenuBar() {
  const { session, role } = useAuth();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef(null);
  const firstLinkRef = useRef(null);

  useEffect(() => {
    if (open && firstLinkRef.current) {
      firstLinkRef.current.focus();
    }
  }, [open]);

  function handleMenuKeyDown(event) {
    if (event.key === "Escape") {
      setOpen(false);
      if (toggleRef.current) {
        toggleRef.current.focus();
      }
    }
  }

  return (
    <header className="menu-bar">
      <button
        ref={toggleRef}
        type="button"
        className="menu-toggle"
        tabIndex={0}
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        ☰
      </button>
      {open && (
        <nav className="menu-dropdown" onKeyDown={handleMenuKeyDown}>
          {role && <span className="menu-role">{role}</span>}
          <span className="menu-email">{session?.user?.email}</span>
          <NavLink
            ref={firstLinkRef}
            to="/"
            end
            tabIndex={0}
            onClick={() => setOpen(false)}
          >
            Ask
          </NavLink>
          <NavLink to="/history" tabIndex={0} onClick={() => setOpen(false)}>
            History
          </NavLink>
          {role === "admin" && (
            <>
              <NavLink
                to="/admin/users"
                tabIndex={0}
                onClick={() => setOpen(false)}
              >
                Users
              </NavLink>
              <NavLink
                to="/admin/requests"
                tabIndex={0}
                onClick={() => setOpen(false)}
              >
                Requests
              </NavLink>
            </>
          )}
          <button
            type="button"
            className="link-button"
            tabIndex={0}
            onClick={() => supabase.auth.signOut()}
          >
            Log out
          </button>
        </nav>
      )}
    </header>
  );
}
