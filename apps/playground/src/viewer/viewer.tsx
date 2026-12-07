import { useEffect, useState } from "react";
import { tare } from "@nico.lindenlauf/tare";
import { useRead, useReadMode } from "@nico.lindenlauf/tare/react";
import { ZOOM } from "./viewer.settings.ts";

/** Stands in for a simulation: a new zoom every frame, driven into the setting. */
const useSimulation = (running: boolean) => {
  const [live, setLive] = useState<number>();
  useEffect(() => {
    if (!running) return;
    let frame = requestAnimationFrame(function step(time) {
      const zoom = Math.round((1.5 + Math.sin(time / 600)) * 100) / 100;
      setLive(zoom);
      tare.drive(ZOOM, zoom);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [running]);
  return live;
};

export const Viewer = () => {
  const zoom = useRead(ZOOM);
  const driven = useReadMode(ZOOM) === "throttle";
  const live = useSimulation(driven);

  return (
    <section>
      <h2>Viewer</h2>
      <div className="row">
        <label>
          <input
            type="checkbox"
            checked={driven}
            onChange={(event) => tare.writeMode(ZOOM, event.target.checked ? "throttle" : "manual")}
          />
          Driven by the simulation (throttle)
        </label>
      </div>
      <div className="row">
        <input
          type="range"
          min={0.5}
          max={2.5}
          step={0.01}
          disabled={driven}
          value={driven ? (live ?? zoom) : zoom}
          onChange={(event) => tare.write(ZOOM, Number(event.target.value))}
        />
        <span>
          {driven && live !== undefined && <>simulated {live.toFixed(2)} · </>}
          kept {zoom.toFixed(2)}
        </span>
      </div>
      <div className="zoom" style={{ transform: `scale(${driven ? (live ?? zoom) : zoom})` }}>
        ⚔
      </div>
    </section>
  );
};
