import { useEffect } from "react";
import { tare } from "@nico.lindenlauf/tare";
import { useRead } from "@nico.lindenlauf/tare/react";
import { THEME } from "./app.settings.ts";
import { Market } from "./market/market.tsx";
import { Scopes } from "./scopes.tsx";
import { Viewer } from "./viewer/viewer.tsx";

export const App = () => {
  const theme = useRead(THEME);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <main>
      <header className="row">
        <h1 className="grow">tare</h1>
        <button onClick={() => tare.write(THEME, theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? "Light" : "Dark"} theme
        </button>
      </header>
      <Market />
      <Viewer />
      <Scopes />
    </main>
  );
};
