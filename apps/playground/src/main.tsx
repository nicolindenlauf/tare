import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { tare } from "@nico.lindenlauf/tare";
import { name } from "../package.json";
import { App } from "./app.tsx";
import "./style.css";

// Every feature declares its settings next to itself; all of them are in before tare starts.
import.meta.glob("/src/**/*.settings.ts", { eager: true });
tare.start({ namespace: name });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
