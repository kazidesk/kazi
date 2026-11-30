import React, { useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';

type UnitCategory =
  | 'length'
  | 'mass'
  | 'area'
  | 'volume'
  | 'temperature'
  | 'speed'
  | 'time'
  | 'data'
  | 'energy'
  | 'power';

interface UnitOption {
  id: string;
  label: string;
  factorToBase: number; // ignored for temperature
}

const UNIT_GROUPS: Record<UnitCategory, { name: string; units: UnitOption[] }> = {
  length: {
    name: 'Length',
    units: [
      { id: 'mm', label: 'Millimeter (mm)', factorToBase: 0.001 },
      { id: 'cm', label: 'Centimeter (cm)', factorToBase: 0.01 },
      { id: 'm', label: 'Meter (m)', factorToBase: 1 },
      { id: 'km', label: 'Kilometer (km)', factorToBase: 1000 },
      { id: 'in', label: 'Inch (in)', factorToBase: 0.0254 },
      { id: 'ft', label: 'Foot (ft)', factorToBase: 0.3048 },
      { id: 'yd', label: 'Yard (yd)', factorToBase: 0.9144 },
      { id: 'mi', label: 'Mile (mi)', factorToBase: 1609.344 },
    ],
  },
  mass: {
    name: 'Mass',
    units: [
      { id: 'mg', label: 'Milligram (mg)', factorToBase: 0.000001 },
      { id: 'g', label: 'Gram (g)', factorToBase: 0.001 },
      { id: 'kg', label: 'Kilogram (kg)', factorToBase: 1 },
      { id: 't', label: 'Metric Tonne (t)', factorToBase: 1000 },
      { id: 'oz', label: 'Ounce (oz)', factorToBase: 0.028349523125 },
      { id: 'lb', label: 'Pound (lb)', factorToBase: 0.45359237 },
    ],
  },
  area: {
    name: 'Area',
    units: [
      { id: 'cm2', label: 'Square cm (cm²)', factorToBase: 0.0001 },
      { id: 'm2', label: 'Square m (m²)', factorToBase: 1 },
      { id: 'ha', label: 'Hectare (ha)', factorToBase: 10000 },
      { id: 'km2', label: 'Square km (km²)', factorToBase: 1000000 },
      { id: 'ft2', label: 'Square ft (ft²)', factorToBase: 0.09290304 },
      { id: 'acre', label: 'Acre', factorToBase: 4046.8564224 },
    ],
  },
  volume: {
    name: 'Volume',
    units: [
      { id: 'ml', label: 'Milliliter (mL)', factorToBase: 0.001 },
      { id: 'l', label: 'Liter (L)', factorToBase: 1 },
      { id: 'm3', label: 'Cubic Meter (m³)', factorToBase: 1000 },
      { id: 'tsp', label: 'Teaspoon (US)', factorToBase: 0.00492892 },
      { id: 'cup', label: 'Cup (US)', factorToBase: 0.236588 },
      { id: 'gal', label: 'Gallon (US)', factorToBase: 3.785411784 },
    ],
  },
  temperature: {
    name: 'Temperature',
    units: [
      { id: 'c', label: 'Celsius (°C)', factorToBase: 1 },
      { id: 'f', label: 'Fahrenheit (°F)', factorToBase: 1 },
      { id: 'k', label: 'Kelvin (K)', factorToBase: 1 },
    ],
  },
  speed: {
    name: 'Speed',
    units: [
      { id: 'mps', label: 'Meters / sec (m/s)', factorToBase: 1 },
      { id: 'kmh', label: 'Kilometers / hr (km/h)', factorToBase: 1 / 3.6 },
      { id: 'mph', label: 'Miles / hr (mph)', factorToBase: 0.44704 },
      { id: 'knot', label: 'Knots (kn)', factorToBase: 0.514444 },
    ],
  },
  time: {
    name: 'Time',
    units: [
      { id: 'ms', label: 'Millisecond (ms)', factorToBase: 0.001 },
      { id: 's', label: 'Second (s)', factorToBase: 1 },
      { id: 'min', label: 'Minute (min)', factorToBase: 60 },
      { id: 'hr', label: 'Hour (h)', factorToBase: 3600 },
      { id: 'day', label: 'Day (d)', factorToBase: 86400 },
      { id: 'wk', label: 'Week (wk)', factorToBase: 604800 },
    ],
  },
  data: {
    name: 'Data Size',
    units: [
      { id: 'b', label: 'Byte (B)', factorToBase: 1 },
      { id: 'kb', label: 'Kilobyte (KB · 1024)', factorToBase: 1024 },
      { id: 'mb', label: 'Megabyte (MB · 1024²)', factorToBase: 1024 ** 2 },
      { id: 'gb', label: 'Gigabyte (GB · 1024³)', factorToBase: 1024 ** 3 },
      { id: 'tb', label: 'Terabyte (TB · 1024⁴)', factorToBase: 1024 ** 4 },
    ],
  },
  energy: {
    name: 'Energy',
    units: [
      { id: 'j', label: 'Joule (J)', factorToBase: 1 },
      { id: 'kj', label: 'Kilojoule (kJ)', factorToBase: 1000 },
      { id: 'wh', label: 'Watt-hour (Wh)', factorToBase: 3600 },
      { id: 'kwh', label: 'Kilowatt-hour (kWh)', factorToBase: 3600000 },
      { id: 'kcal', label: 'Kilocalorie (kcal)', factorToBase: 4184 },
      { id: 'btu', label: 'BTU', factorToBase: 1055.05585 },
    ],
  },
  power: {
    name: 'Power',
    units: [
      { id: 'w', label: 'Watt (W)', factorToBase: 1 },
      { id: 'kw', label: 'Kilowatt (kW)', factorToBase: 1000 },
      { id: 'mw', label: 'Megawatt (MW)', factorToBase: 1000000 },
      { id: 'hp', label: 'Horsepower (hp)', factorToBase: 745.699872 },
    ],
  },
};

function convertTemp(value: number, from: string, to: string): number {
  let celsius = value;
  if (from === 'f') celsius = (value - 32) * (5 / 9);
  else if (from === 'k') celsius = value - 273.15;

  if (to === 'c') return celsius;
  if (to === 'f') return celsius * (9 / 5) + 32;
  return celsius + 273.15;
}

export const UnitConverter: React.FC = () => {
  const [category, setCategory] = useState<UnitCategory>('length');
  const units = UNIT_GROUPS[category].units;
  const [fromId, setFromId] = useState(units[2].id);
  const [toId, setToId] = useState(units[3].id);
  const [inputVal, setInputVal] = useState<string>('1');

  const handleCategoryChange = (next: UnitCategory) => {
    setCategory(next);
    const list = UNIT_GROUPS[next].units;
    setFromId(list[0].id);
    setToId(list[Math.min(1, list.length - 1)].id);
  };

  const result = useMemo(() => {
    const val = parseFloat(inputVal);
    if (!Number.isFinite(val)) return '—';
    if (category === 'temperature') {
      const out = convertTemp(val, fromId, toId);
      return Number(out.toPrecision(8)).toString();
    }
    const fromU = units.find((u) => u.id === fromId) ?? units[0];
    const toU = units.find((u) => u.id === toId) ?? units[0];
    const baseVal = val * fromU.factorToBase;
    const out = baseVal / toU.factorToBase;
    return Number(out.toPrecision(10)).toString();
  }, [inputVal, category, fromId, toId, units]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Unit Converter
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Instant offline conversions across length, mass, area, volume, temperature, speed, time, data, energy, and power.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {(Object.keys(UNIT_GROUPS) as UnitCategory[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => handleCategoryChange(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              category === key
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {UNIT_GROUPS[key].name}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid items-end gap-4 sm:grid-cols-11">
          <div className="space-y-2 sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              From
            </label>
            <input
              type="number"
              step="any"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-center sm:col-span-1">
            <button
              type="button"
              onClick={() => {
                setFromId(toId);
                setToId(fromId);
              }}
              className="rounded-lg border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Swap units"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2 sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              To
            </label>
            <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-base font-semibold text-blue-600 tabular-nums dark:border-slate-800 dark:bg-slate-950 dark:text-blue-400">
              {result}
            </div>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};
