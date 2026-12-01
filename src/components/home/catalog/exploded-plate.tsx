"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { CatalogSector } from "./sectors";

/**
 * Fig. 1: an exploded isometric drawing of a workbook's sheets, drawn as
 * blueprint line work, with numbered leader lines out to each sheet's name.
 * On every slide change the sheets are assembled one at a time, top first.
 */

const COS = 0.866;
const SIN = 0.5;
const W = 200; // sheet width (local units)
const H = 150; // sheet depth
const GAP = 46; // vertical spacing between sheets
const CX = 176;
const CY = 182;

const ease = [0.16, 1, 0.3, 1] as const;

function lift(i: number) {
  // Sheet 0 is the top of the stack.
  return (3 - i) * GAP;
}

/** Project a local sheet point onto the drawing. */
function project(x: number, y: number, i: number) {
  return { x: CX + (x - y) * COS, y: CY - lift(i) + (x + y) * SIN };
}

function SheetFace({ i, top }: { i: number; top: boolean }) {
  const matrix = `matrix(${COS} ${SIN} ${-COS} ${SIN} ${CX} ${CY - lift(i)})`;
  const cols = [40, 80, 120, 160];
  const rows = [22, 44, 66, 88, 110, 132];
  return (
    <g transform={matrix}>
      <rect
        width={W}
        height={H}
        fill={top ? "rgb(255 255 255 / 0.14)" : "rgb(255 255 255 / 0.06)"}
        stroke="#fff"
        strokeWidth={1.4}
        vectorEffect="non-scaling-stroke"
      />
      {/* sheet tab */}
      <path d={`M 0 0 L 0 -14 L 46 -14 L 52 0`} fill="none" stroke="#fff" strokeWidth={1.1} vectorEffect="non-scaling-stroke" />
      {top ? (
        <>
          {/* KPI tiles */}
          {[0, 1, 2, 3].map((k) => (
            <rect
              key={k}
              x={10 + k * 46}
              y={12}
              width={40}
              height={26}
              fill="rgb(255 255 255 / 0.12)"
              stroke="#fff"
              strokeOpacity={0.8}
              strokeWidth={0.9}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {/* bar chart */}
          {[38, 54, 46, 70, 62, 84, 76, 92].map((h, k) => (
            <rect
              key={k}
              x={14 + k * 22}
              y={140 - h}
              width={13}
              height={h}
              fill="rgb(255 255 255 / 0.55)"
            />
          ))}
          <line x1={10} y1={140} x2={190} y2={140} stroke="#fff" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </>
      ) : (
        <>
          {cols.map((x) => (
            <line key={`c${x}`} x1={x} y1={0} x2={x} y2={H} stroke="#fff" strokeOpacity={0.35} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
          ))}
          {rows.map((y) => (
            <line key={`r${y}`} x1={0} y1={y} x2={W} y2={y} stroke="#fff" strokeOpacity={0.35} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
          ))}
          {/* header row hatched, like a ruled ledger */}
          <rect x={0} y={0} width={W} height={22} fill="url(#plate-hatch)" />
          {/* a few filled entries so each sheet reads as "in use" */}
          {rows.slice(0, 3 + (i % 3)).map((y, k) => (
            <rect key={k} x={4} y={y + 7} width={28 + ((k * 13 + i * 7) % 30)} height={7} fill="rgb(255 255 255 / 0.5)" />
          ))}
        </>
      )}
    </g>
  );
}

export function ExplodedPlate({ sector, slideKey }: { sector: CatalogSector; slideKey: string }) {
  const reduce = useReducedMotion();

  return (
    <svg
      viewBox="0 0 600 400"
      className="h-auto w-full"
      role="img"
      aria-labelledby={`fig-${slideKey}-title`}
    >
      <title id={`fig-${slideKey}-title`}>
        {`Exploded view of the ${sector.system}: ${sector.sheets.map((s) => s.name).join(", ")}.`}
      </title>
      <defs>
        <pattern id="plate-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.2" />
        </pattern>
      </defs>

      {/* centre line the sheets assemble along */}
      <line
        x1={CX}
        y1={18}
        x2={CX}
        y2={CY + 10}
        stroke="#fff"
        strokeOpacity={0.35}
        strokeDasharray="10 4 2 4"
        strokeWidth={1}
      />

      {/* Draw bottom sheet first so upper sheets overlap it. */}
      {[3, 2, 1, 0].map((i) => {
        const order = i; // top sheet lands first
        const corner = project(W, 0, i);
        const labelY = 64 + i * 82;
        const labelX = 418;
        const elbowX = 392;
        return (
          <motion.g
            key={`${slideKey}-${i}`}
            initial={reduce ? false : { opacity: 0, y: -28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.12 + order * 0.14, ease }}
          >
            <SheetFace i={i} top={i === 0} />
            {/* leader line from the sheet's far corner to its label */}
            <motion.path
              d={`M ${corner.x} ${corner.y} L ${elbowX} ${labelY} L ${labelX - 16} ${labelY}`}
              fill="none"
              stroke="#fff"
              strokeWidth={1}
              initial={reduce ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.5, delay: 0.45 + order * 0.14, ease }}
            />
            <circle cx={corner.x} cy={corner.y} r={2.6} fill="#fff" />
            <circle cx={labelX - 4} cy={labelY} r={11} fill="none" stroke="#fff" strokeWidth={1.2} />
            <text
              x={labelX - 4}
              y={labelY + 4}
              textAnchor="middle"
              fill="#fff"
              style={{ font: "700 12px var(--font-catalog)" }}
            >
              {i + 1}
            </text>
            <text x={labelX + 14} y={labelY - 2} fill="#fff" style={{ font: "700 15px var(--font-catalog)", fontStretch: "75%" }}>
              {sector.sheets[i].name.toUpperCase()}
            </text>
            <text x={labelX + 14} y={labelY + 15} fill="#c9d0f7" style={{ font: "400 12px var(--font-catalog)" }}>
              {sector.sheets[i].note}
            </text>
          </motion.g>
        );
      })}
    </svg>
  );
}
