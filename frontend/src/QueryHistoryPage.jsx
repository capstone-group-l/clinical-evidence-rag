import { useEffect, useState } from "react";
import { getQueryHistory } from "./api";
import { useAuth } from "./auth-context";
import ScreenReaderStatus from "./screen-reader-status";

function HistoryItem({ query }) {
  return (
    <article className="history-item">
      <h2>{query.query_text}</h2>
      <p className="history-time">
        {new Date(query.created_at).toLocaleString()}
      </p>
      <h3>Response</h3>
      <p>{query.response_text || "No answer was generated."}</p>
      <h3>Sources</h3>
      <SourceList sources={query.sources} />
    </article>
  );
}

function SourceList({ sources }) {
  if (sources.length === 0) {
    return <p>No cited sources.</p>;
  }

  return (
    <ul className="sources">
      {sources.map(({ chunk, supported }) => (
        <li key={chunk.id}>
          <details>
            <summary>
              {chunk.title} (chunk ID: {chunk.id})
              {supported ? "" : " - not supported"}
            </summary>
            <div className="source-body">
              <p>{chunk.text}</p>
              {chunk.source_url && (
                <a
                  href={chunk.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open source
                </a>
              )}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

export default function QueryHistoryPage() {
  const { session } = useAuth();
  const [state, setState] = useState({ status: "loading" });

  useEffect(() => {
    let active = true;
    getQueryHistory(session?.access_token)
      .then((items) => {
        if (active) setState({ status: "loaded", items });
      })
      .catch(() => {
        if (active) setState({ status: "error" });
      });
    return () => {
      active = false;
    };
  }, [session?.access_token]);

  let content;
  let announcement = "";
  if (state.status === "loading") {
    content = <p>Loading query history...</p>;
  } else if (state.status === "error") {
    content = (
      <p className="status status-error" role="alert">
        Could not load your query history. Please try again later.
      </p>
    );
  } else if (state.items.length === 0) {
    content = <p>No previous queries.</p>;
    announcement = "No previous queries.";
  } else {
    content = state.items.map((query) => (
      <HistoryItem query={query} key={query.query_id} />
    ));
    if (state.items.length === 1) {
      announcement = "Loaded 1 previous query.";
    } else {
      announcement = `Loaded ${state.items.length} previous queries.`;
    }
  }

  return (
    <main>
      <ScreenReaderStatus message={announcement} />
      <h1>History</h1>
      {content}
    </main>
  );
}
