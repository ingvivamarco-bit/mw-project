import { useMemo, useState } from "react";
import type { Project, ScheduleResult } from "../engine";
import {
  costAnalysis,
  formatCurrency,
  formatDateIT,
  monthLabelIT,
  parseEuro,
  todayISO,
  updateTask,
  type EarnedValueRow,
} from "../engine";

interface Props {
  project: Project;
  sched: ScheduleResult;
  apply: (fn: (p: Project) => Project) => void;
}

const money = (v: number | null) => (v === null ? "—" : formatCurrency(v));
const index = (v: number | null) =>
  v === null ? "—" : v.toFixed(2).replace(".", ",");
const signed = (v: number | null) =>
  v === null ? "—" : `${v > 0 ? "+" : ""}${formatCurrency(v)}`;
const cls = (v: number | null, goodWhenPositive = true) =>
  v === null || Math.abs(v) < 0.005
    ? ""
    : v > 0 === goodWhenPositive
      ? "good"
      : "bad";
const idxCls = (v: number | null) =>
  v === null ? "" : v >= 0.995 ? "good" : "bad";

/** Cella del budget: modificabile, scritta all'italiana. */
function BudgetCell({
  value,
  rolled,
  onCommit,
}: {
  value: number | undefined;
  rolled: number | null;
  onCommit: (v: number | null) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const shown =
    value !== undefined
      ? formatCurrency(value)
      : rolled !== null
        ? formatCurrency(rolled)
        : "";
  return (
    <td
      className={`budget ${value === undefined && rolled !== null ? "rolled" : ""}`}
    >
      <input
        value={text ?? shown}
        placeholder="—"
        title={
          value === undefined && rolled !== null
            ? "Somma dei budget delle attività del ramo. Scrivi un importo per fissarlo."
            : "Budget (€). Vuoto per toglierlo."
        }
        onFocus={() =>
          setText(value !== undefined ? String(value).replace(".", ",") : "")
        }
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text !== null) {
            const v = parseEuro(text);
            if (!Number.isNaN(v) && v !== (value ?? null)) onCommit(v);
          }
          setText(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setText(null);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
    </td>
  );
}

/** Curva a S dei costi cumulati: previsto, baseline, budget e valore acquisito alla data di stato. */
function CostCurve({
  analysis,
  budget,
}: {
  analysis: ReturnType<typeof costAnalysis>;
  budget: number | null;
}) {
  const { curve, total, statusDate } = analysis;
  if (curve.length < 2) return null;
  const W = 900;
  const H = 230;
  const L = 86;
  const R = 16;
  const T = 14;
  const B = 28;
  const maxY =
    Math.max(
      1,
      ...curve.map((c) => Math.max(c.planned, c.baseline ?? 0)),
      budget ?? 0,
      total.eac,
    ) * 1.05;
  const x = (i: number) => L + (i / (curve.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / maxY) * (H - T - B);
  const path = (f: (c: (typeof curve)[number]) => number | null) =>
    curve
      .map((c, i) => [i, f(c)] as const)
      .filter(([, v]) => v !== null)
      .map(
        ([i, v], k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(v!).toFixed(1)}`,
      )
      .join(" ");
  const statusIdx = curve.findIndex((c) => c.date >= statusDate);
  const sx =
    statusIdx < 0
      ? statusDate > curve[curve.length - 1].date
        ? x(curve.length - 1)
        : null
      : x(statusIdx);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxY);
  const months: { i: number; label: string }[] = [];
  curve.forEach((c, i) => {
    const m = c.date.slice(0, 7);
    if (i === 0 || curve[i - 1].date.slice(0, 7) !== m)
      months.push({ i, label: monthLabelIT(c.date) });
  });
  const step = Math.ceil(months.length / 12);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="cost-curve"
      role="img"
      aria-label="Curva dei costi cumulati"
    >
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e6e6e6" />
          <text x={L - 6} y={y(v) + 4} textAnchor="end" className="axis">
            {formatCurrency(Math.round(v)).replace(/,00\s?€/, " €")}
          </text>
        </g>
      ))}
      {months
        .filter((_, k) => k % step === 0)
        .map((m) => (
          <text key={m.i} x={x(m.i)} y={H - 8} className="axis">
            {m.label}
          </text>
        ))}
      {budget !== null && (
        <>
          <line
            x1={L}
            x2={W - R}
            y1={y(budget)}
            y2={y(budget)}
            stroke="var(--green)"
            strokeDasharray="6 4"
          />
          <text
            x={W - R}
            y={y(budget) - 4}
            textAnchor="end"
            className="axis"
            fill="var(--green)"
          >
            Budget
          </text>
        </>
      )}
      {curve[0].baseline !== null && (
        <path
          d={path((c) => c.baseline)}
          fill="none"
          stroke="var(--baseline)"
          strokeWidth={2.5}
        />
      )}
      <path
        d={path((c) => c.planned)}
        fill="none"
        stroke="var(--bar)"
        strokeWidth={2.5}
      />
      {sx !== null && (
        <>
          <line
            x1={sx}
            x2={sx}
            y1={T}
            y2={H - B}
            stroke="var(--today)"
            strokeDasharray="3 3"
          />
          {total.ev !== null && (
            <circle cx={sx} cy={y(total.ev)} r={5} fill="var(--progress)" />
          )}
          <rect
            x={sx - 4}
            y={y(total.ac) - 4}
            width={8}
            height={8}
            fill="var(--critical)"
          />
        </>
      )}
    </svg>
  );
}

/** Vista "Costi": budget, costo previsto e costo realizzato (valore acquisito). */
export function CostView({ project, sched, apply }: Props) {
  const today = todayISO();
  const analysis = useMemo(
    () => costAnalysis(project, sched, today),
    [project, sched, today],
  );
  const { total, rows, statusDate } = analysis;
  const hasBl = total.bac !== null;
  const budget = total.budget;
  const card = (
    label: string,
    value: string,
    title: string,
    className = "",
  ) => (
    <div className={`cost-card ${className}`} title={title}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
  const evCells = (r: EarnedValueRow) =>
    hasBl && (
      <>
        <td>{money(r.bac)}</td>
        <td>{money(r.pv)}</td>
        <td>{money(r.ev)}</td>
        <td>{money(r.ac)}</td>
        <td className={cls(r.sv)}>{signed(r.sv)}</td>
        <td className={cls(r.cv)}>{signed(r.cv)}</td>
        <td className={idxCls(r.spi)}>{index(r.spi)}</td>
        <td className={idxCls(r.cpi)}>{index(r.cpi)}</td>
        <td>{money(r.eac)}</td>
      </>
    );
  return (
    <div className="cost-view">
      <div className="cost-head">
        <label>
          Data di stato{" "}
          <input
            type="date"
            value={statusDate}
            onChange={(e) => {
              const v = e.target.value;
              apply((p) => {
                const { statusDate: _s, ...rest } = p;
                return v && v !== today ? { ...rest, statusDate: v } : rest;
              });
            }}
          />
        </label>
        {project.statusDate && (
          <button
            onClick={() => apply((p) => ({ ...p, statusDate: undefined }))}
            title="Usa la data odierna"
          >
            Oggi
          </button>
        )}
        <span className="hint">
          {hasBl
            ? `Baseline del ${project.baselineSavedOn ? formatDateIT(project.baselineSavedOn) : "—"}. Il costo effettivo è il costo previsto × % completamento.`
            : "Per il costo realizzato imposta la baseline (vista Gantt → Imposta baseline) e aggiorna le % di completamento."}
        </span>
      </div>
      <div className="cost-cards">
        {card("Budget", money(budget), "Somma dei budget impostati")}
        {card(
          "Costo previsto",
          money(total.cost),
          "Costo calcolato dalle risorse assegnate",
        )}
        {budget !== null &&
          card(
            "Scostamento dal budget",
            signed(budget - total.cost),
            "Budget − costo previsto (positivo = margine)",
            cls(budget - total.cost),
          )}
        {hasBl &&
          card(
            "Baseline (BAC)",
            money(total.bac),
            "Costo della baseline: budget al completamento",
          )}
        {hasBl &&
          card(
            "Valore pianificato (PV)",
            money(total.pv),
            "Costo della baseline del lavoro previsto entro la data di stato (CBLP)",
          )}
        {hasBl &&
          card(
            "Valore acquisito (EV)",
            money(total.ev),
            "Costo della baseline del lavoro eseguito (CBLR)",
          )}
        {card(
          "Costo effettivo (AC)",
          money(total.ac),
          "Costo del lavoro eseguito (CELR)",
        )}
        {hasBl &&
          card(
            "SPI",
            index(total.spi),
            "Indice di prestazione dei tempi EV/PV: sotto 1 in ritardo",
            idxCls(total.spi),
          )}
        {hasBl &&
          card(
            "CPI",
            index(total.cpi),
            "Indice di prestazione dei costi EV/AC: sotto 1 si spende più del previsto",
            idxCls(total.cpi),
          )}
        {card(
          "Stima a finire (EAC)",
          money(total.eac),
          "BAC / CPI; senza avanzamento è il costo previsto",
        )}
      </div>
      <div className="cost-chart">
        <CostCurve analysis={analysis} budget={budget} />
        <div className="cost-legend">
          <span>
            <i style={{ background: "var(--bar)" }} /> Costo previsto cumulato
          </span>
          {hasBl && (
            <span>
              <i style={{ background: "var(--baseline)" }} /> Baseline (valore
              pianificato)
            </span>
          )}
          {budget !== null && (
            <span>
              <i className="dash" /> Budget
            </span>
          )}
          {hasBl && (
            <span>
              <i className="dot" /> Valore acquisito alla data di stato
            </span>
          )}
          <span>
            <i className="sq" /> Costo effettivo alla data di stato
          </span>
        </div>
      </div>
      <div className="usage">
        <table className="cost-table">
          <thead>
            <tr>
              <th>WBS</th>
              <th className="name">Nome attività</th>
              <th>Budget</th>
              <th>Costo previsto</th>
              <th>Var. budget</th>
              <th>% compl.</th>
              {hasBl && (
                <>
                  <th title="Budget al completamento (costo della baseline)">
                    BAC
                  </th>
                  <th title="Valore pianificato (CBLP)">PV</th>
                  <th title="Valore acquisito (CBLR)">EV</th>
                  <th title="Costo effettivo (CELR)">AC</th>
                  <th title="Variazione pianificazione EV − PV">SV</th>
                  <th title="Variazione costo EV − AC">CV</th>
                  <th>SPI</th>
                  <th>CPI</th>
                  <th title="Stima a finire">EAC</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {project.tasks.map((t) => {
              const st = sched.tasks.get(t.id);
              const r = rows.get(t.id);
              if (!st || !r) return null;
              const varBudget = r.budget !== null ? r.budget - r.cost : null;
              return (
                <tr key={t.id} className={st.isSummary ? "summary" : ""}>
                  <td className="mono">{st.wbs}</td>
                  <td
                    className="name"
                    style={{ paddingLeft: 6 + (t.outlineLevel - 1) * 14 }}
                  >
                    {t.name}
                  </td>
                  <BudgetCell
                    value={t.budget}
                    rolled={st.isSummary ? r.budget : null}
                    onCommit={(v) =>
                      apply((p) =>
                        updateTask(p, t.id, { budget: v ?? undefined }),
                      )
                    }
                  />
                  <td>{money(r.cost)}</td>
                  <td className={cls(varBudget)}>{signed(varBudget)}</td>
                  <td>{st.percentComplete}%</td>
                  {evCells(r)}
                </tr>
              );
            })}
            <tr className="summary total">
              <td />
              <td className="name">Totale progetto</td>
              <td>{money(budget)}</td>
              <td>{money(total.cost)}</td>
              <td className={cls(budget !== null ? budget - total.cost : null)}>
                {signed(budget !== null ? budget - total.cost : null)}
              </td>
              <td />
              {evCells(total)}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
