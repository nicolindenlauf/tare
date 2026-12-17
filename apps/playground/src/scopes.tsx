import { useEffect, useState } from "react";
import { tare, type Change } from "@nico.lindenlauf/tare";
import { useCanRedo, useCanUndo } from "@nico.lindenlauf/tare/react";

const SCOPES = ["", "theme", "weapons", "weapons/market", "weapons/viewer"];

const UndoRedo = ({ path }: { path: string }) => (
  <>
    <button disabled={!useCanUndo(path)} onClick={() => tare.undo(path)}>
      Undo
    </button>
    <button disabled={!useCanRedo(path)} onClick={() => tare.redo(path)}>
      Redo
    </button>
  </>
);

/** Re-renders on every change inside the path, and gives the last few. */
const useChanges = (path: string) => {
  const [changes, setChanges] = useState<readonly Change[]>([]);
  useEffect(
    () => tare.subscribe(path, (change) => setChanges((last) => [change, ...last].slice(0, 6))),
    [path],
  );
  return changes;
};

export const Scopes = () => {
  const changes = useChanges("");
  const [text, setText] = useState("");
  const [report, setReport] = useState("");

  const run = (action: () => unknown) => {
    try {
      const result = action();
      setReport(typeof result === "object" ? JSON.stringify(result) : "");
    } catch (error) {
      setReport(String(error));
    }
  };

  return (
    <section>
      <h2>Scopes</h2>
      <table>
        <tbody>
          {SCOPES.map((path) => (
            <tr key={path}>
              <td>
                <code>{path === "" ? '"" (everything)' : path}</code>
              </td>
              <td className="row">
                <UndoRedo path={path} />
                <button onClick={() => tare.reset(path)}>Reset</button>
                <button onClick={() => setText(JSON.stringify(tare.export(path), null, 2))}>
                  Export
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <textarea
        rows={8}
        value={text}
        placeholder="An export lands here; edit it, then import it back."
        onChange={(event) => setText(event.target.value)}
      />
      <div className="row">
        <button onClick={() => run(() => tare.import(text))}>Import (replace)</button>
        <button onClick={() => run(() => tare.import(text, { replace: false }))}>
          Import (merge)
        </button>
        <code className="hint">{report}</code>
      </div>
      <h2>Changes</h2>
      <ol className="hint">
        {changes.map((change, index) => (
          <li key={changes.length - index}>
            <code>
              {change.cause}: {change.key} {JSON.stringify(change.previous.value)} →{" "}
              {JSON.stringify(change.value)}
              {change.mode !== change.previous.mode &&
                ` (${change.previous.mode} → ${change.mode})`}
            </code>
          </li>
        ))}
      </ol>
    </section>
  );
};
