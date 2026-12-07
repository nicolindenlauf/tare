import { useEffect, useState } from "react";
import { tare } from "@nico.lindenlauf/tare";
import { useRead } from "@nico.lindenlauf/tare/react";
import { SEARCH, SORT } from "./market.settings.ts";

const WEAPONS = [
  { name: "Axe", price: 40, damage: 12 },
  { name: "Bow", price: 55, damage: 9 },
  { name: "Mace", price: 35, damage: 14 },
  { name: "Spear", price: 30, damage: 11 },
  { name: "Sword", price: 60, damage: 13 },
];

export const Market = () => {
  const sort = useRead(SORT);
  const search = useRead(SEARCH);
  // The field keeps its own text while the search rests, and takes the setting's whenever it
  // changes (undo, reset, import, another tab).
  const [text, setText] = useState(search);
  useEffect(() => tare.subscribe(SEARCH, ({ value }) => setText(value)), []);

  const direction = sort.desc ? -1 : 1;
  const rows = WEAPONS.filter((weapon) =>
    weapon.name.toLowerCase().includes(search.toLowerCase()),
  ).toSorted(
    (a, b) => direction * (a[sort.by] < b[sort.by] ? -1 : a[sort.by] > b[sort.by] ? 1 : 0),
  );

  return (
    <section>
      <h2>Market</h2>
      <div className="row">
        <input
          placeholder="Search (debounce)"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            tare.write(SEARCH, event.target.value);
          }}
        />
        <select
          value={sort.by}
          onChange={(event) =>
            tare.write(SORT, { ...sort, by: event.target.value as typeof sort.by })
          }
        >
          <option value="name">Name</option>
          <option value="price">Price</option>
          <option value="damage">Damage</option>
        </select>
        <label>
          <input
            type="checkbox"
            checked={sort.desc}
            onChange={(event) => tare.write(SORT, { ...sort, desc: event.target.checked })}
          />
          Descending
        </label>
      </div>
      <table>
        <tbody>
          {rows.map((weapon) => (
            <tr key={weapon.name}>
              <td>{weapon.name}</td>
              <td>{weapon.price} g</td>
              <td>{weapon.damage} dmg</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};
