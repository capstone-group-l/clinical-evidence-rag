import { useEffect, useState } from "react";
import { useAuth } from "./auth-context";
import { approveUser, getUsers, rejectUser } from "./api";
import ScreenReaderStatus from "./screen-reader-status";

export default function UsersPage({ pendingOnly = false }) {
  const { session } = useAuth();
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [reload, setReload] = useState(0);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    let active = true;
    const status = pendingOnly ? "pending" : undefined;
    getUsers(session?.access_token, page, status)
      .then((result) => {
        if (active) {
          setData(result);
          setError(null);
        }
      })
      .catch(() => {
        if (active) setError("Could not load users.");
      });
    return () => {
      active = false;
    };
  }, [session, page, pendingOnly, reload]);

  function handleAction(action, user, doneMessage) {
    action(session?.access_token, user.user_id)
      .then(() => {
        setAnnouncement(`${doneMessage} ${user.email}.`);
        setReload((count) => count + 1);
      })
      .catch(() => setError("Could not update user."));
  }

  let totalPages = 1;
  if (data) {
    totalPages = Math.ceil(data.total / data.page_size);
  }

  return (
    <main>
      <ScreenReaderStatus message={announcement} />
      <h1>{pendingOnly ? "Access requests" : "Users"}</h1>
      {error && (
        <p className="status-error" role="alert">
          {error}
        </p>
      )}
      {!error && !data && <p>Loading...</p>}
      {data && (
        <>
          <div className="table-wrap">
            <table className="users-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  {pendingOnly && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {data.users.map((user) => (
                  <tr key={user.user_id}>
                    <td>{user.email}</td>
                    <td>{user.role}</td>
                    <td>{user.status}</td>
                    {pendingOnly && (
                      <td className="user-actions">
                        <button
                          type="button"
                          onClick={() =>
                            handleAction(approveUser, user, "Approved")
                          }
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAction(rejectUser, user, "Rejected")
                          }
                        >
                          Reject
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className="pagination" aria-label="Pagination">
            <button
              type="button"
              onClick={() => setPage(page - 1)}
              disabled={page <= 1}
            >
              Previous
            </button>
            <span>
              Page {page} of {totalPages} - {data.total} users
            </span>
            <button
              type="button"
              onClick={() => setPage(page + 1)}
              disabled={page >= totalPages}
            >
              Next
            </button>
          </nav>
        </>
      )}
    </main>
  );
}
