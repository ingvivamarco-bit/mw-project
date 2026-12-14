import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteTasks,
  emptyProject,
  formatCurrency,
  formatDateIT,
  formatDuration,
  indentTasks,
  insertTask,
  linkTasks,
  outdentTasks,
  sampleProject,
  schedule,
  exportMSPDI,
  importMSPDI,
  levelResources,
  setBaseline,
  clearBaseline,
  hasBaseline,
  baselineVariance,
  projectFinishVariance,
  clearLeveling,
  unlinkTasks,
  type Task,
} from '../engine';
import { downloadProject, projectFileName, readProjectFile, saveTextFile, useProjectStore } from './store';
import { TaskTable, tableWidth } from './TaskTable';
import { PrintDialog } from './PrintDialog';
import { preparePrint, type PrintOptions } from './print';
import { Gantt, type Zoom } from './Gantt';
import { ResourceSheet } from './ResourceSheet';
import { ResourceUsage } from './ResourceUsage';
import { TaskInfoDialog } from './TaskInfoDialog';
import { ProjectDialog } from './ProjectDialog';

type View = 'gantt' | 'risorse' | 'uso';

/** Data odierna locale in formato ISO. */
function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function App() {
  const { project, apply, undo, redo, canUndo, canRedo } = useProjectStore();
  const sched = useMemo(() => schedule(project), [project]);
  const [view, setView] = useState<View>('gantt');
  const [zoom, setZoom] = useState<Zoom>('giorni');
  const [showCritical, setShowCritical] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [infoTask, setInfoTask] = useState<number | null>(null);
  const [projectDialog, setProjectDialog] = useState(false);
  const [fileError, setFileError] = useState('');
  const [savedTo, setSavedTo] = useState('');
  const [notice, setNotice] = useState('');
  const [printDialog, setPrintDialog] = useState(false);
  const [printCompact, setPrintCompact] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const xmlRef = useRef<HTMLInputElement>(null);
  const [importReport, setImportReport] = useState<{ name: string; tasks: number; resources: number; warnings: string[] } | null>(null);

  // Righe visibili (i riepiloghi compressi nascondono i discendenti).
  const rows = useMemo(() => {
    const out: Task[] = [];
    let hideBelow: number | null = null;
    for (const t of project.tasks) {
      if (hideBelow !== null && t.outlineLevel > hideBelow) continue;
      hideBelow = null;
      out.push(t);
      if (collapsed.has(t.id) && sched.tasks.get(t.id)?.isSummary) hideBelow = t.outlineLevel;
    }
    return out;
  }, [project.tasks, collapsed, sched]);

  const issuesByTask = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const i of sched.issues) if (i.taskId !== null) m.set(i.taskId, [...(m.get(i.taskId) ?? []), i.message]);
    return m;
  }, [sched]);

  const selectedInOrder = project.tasks.filter((t) => selected.has(t.id)).map((t) => t.id);

  const onSelect = (id: number, e: React.MouseEvent) => {
    if (e.shiftKey && anchor !== null) {
      const ids = rows.map((r) => r.id);
      const [a, b] = [ids.indexOf(anchor), ids.indexOf(id)].sort((x, y) => x - y);
      setSelected(new Set(ids.slice(a, b + 1)));
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      const s = new Set(selected);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      setSelected(s);
    } else setSelected(new Set([id]));
    setAnchor(id);
  };

  const addTask = () => {
    const lastSel = selectedInOrder.length ? project.tasks.findIndex((t) => t.id === selectedInOrder[selectedInOrder.length - 1]) : project.tasks.length - 1;
    const { project: next, id } = insertTask(project, lastSel);
    apply(() => next);
    setSelected(new Set([id]));
    setAnchor(id);
  };

  const save = async () => {
    try {
      const path = await downloadProject(project);
      if (path) setSavedTo(path);
      setFileError('');
    } catch (err) {
      setFileError(`Salvataggio non riuscito: ${(err as Error).message}`);
    }
  };

  const runPrint = (opts: PrintOptions & { compact: boolean }, mode: 'print' | 'pdf') => {
    setPrintDialog(false);
    setPrintCompact(opts.compact);
    // Attende che la tabella sia ridisegnata con le colonne scelte prima di misurare.
    setTimeout(async () => {
      const gantt = document.querySelector('.gantt-body');
      const width = tableWidth(opts.compact, withBaseline) + (gantt ? Number(gantt.getAttribute('width')) : 0);
      const restore = preparePrint(opts, width);
      const done = () => {
        restore();
        setPrintCompact(false);
      };
      try {
        if (mode === 'pdf' && window.mwDesktop?.exportPdf) {
          const path = await window.mwDesktop.exportPdf(projectFileName(project).replace(/\.mwp\.json$/, '.pdf'));
          if (path) setSavedTo(path);
          done();
        } else {
          window.addEventListener('afterprint', done, { once: true });
          window.print();
        }
      } catch (err) {
        setFileError(`Stampa non riuscita: ${(err as Error).message}`);
        done();
      }
    }, 100);
  };

  const importXml = async (f: File | undefined) => {
    if (!f) return;
    try {
      const { project: p, warnings } = importMSPDI(await f.text());
      apply(() => p);
      setSelected(new Set());
      setCollapsed(new Set());
      setFileError('');
      setImportReport({ name: f.name, tasks: p.tasks.length, resources: p.resources.length, warnings });
    } catch (err) {
      setFileError((err as Error).message);
    }
  };

  const exportXml = async () => {
    try {
      const name = projectFileName(project).replace(/\.mwp\.json$/, '.xml');
      const path = await saveTextFile(name, exportMSPDI(project), 'XML di Microsoft Project', 'xml', 'application/xml');
      if (path) setSavedTo(path);
      setFileError('');
    } catch (err) {
      setFileError(`Esportazione non riuscita: ${(err as Error).message}`);
    }
  };

  const removeSelected = () => {
    if (!selectedInOrder.length) return;
    apply((p) => deleteTasks(p, selectedInOrder));
    setSelected(new Set());
  };

  // Scorciatoie da tastiera in stile Project.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || infoTask !== null || projectDialog || printDialog || importReport) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setView('gantt');
        setPrintDialog(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        save();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (view === 'gantt' && e.key === 'Insert') addTask();
      else if (view === 'gantt' && e.key === 'Delete') removeSelected();
      else if (view === 'gantt' && e.altKey && e.shiftKey && e.key === 'ArrowRight') apply((p) => indentTasks(p, selectedInOrder));
      else if (view === 'gantt' && e.altKey && e.shiftKey && e.key === 'ArrowLeft') apply((p) => outdentTasks(p, selectedInOrder));
      else if ((e.ctrlKey || e.metaKey) && e.key === 'F2') apply((p) => linkTasks(p, selectedInOrder));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const openFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const p = await readProjectFile(f);
      apply(() => p);
      setSelected(new Set());
      setCollapsed(new Set());
      setFileError('');
    } catch (err) {
      setFileError(err instanceof SyntaxError ? 'Il file non è un JSON valido' : (err as Error).message);
    }
  };

  const withBaseline = hasBaseline(project);
  const variance = useMemo(() => (withBaseline ? baselineVariance(project, sched) : undefined), [withBaseline, project, sched]);
  const finishVar = withBaseline ? projectFinishVariance(project, sched) : null;

  const totalCost = [...sched.tasks.values()].filter((t) => !t.isSummary).reduce((s, t) => s + t.cost, 0);
  const globalIssues = sched.issues.filter((i) => i.taskId === null);
  const hasSel = selectedInOrder.length > 0;

  return (
    <div className="app">
      <header className="ribbon">
        <div className="title-bar">
          <span className="app-name">MW Project</span>
          <span className="project-name" onDoubleClick={() => setProjectDialog(true)}>
            {project.name}
          </span>
        </div>
        <div className="toolbar">
          <div className="group">
            <button onClick={() => apply(() => emptyProject(todayISO()))} title="Nuovo progetto vuoto (annullabile con Ctrl+Z)">
              Nuovo
            </button>
            <button onClick={() => fileRef.current?.click()}>Apri…</button>
            <button onClick={save} title="Salva su file (Ctrl+S)">
              Salva
            </button>
            <button
              onClick={() => {
                setView('gantt');
                setPrintDialog(true);
              }}
              title="Stampa o salva in PDF (Ctrl+P)"
            >
              Stampa
            </button>
            <button onClick={() => apply(() => sampleProject())} title="Carica il progetto di esempio (annullabile con Ctrl+Z)">
              Esempio
            </button>
            <button onClick={() => xmlRef.current?.click()} title="Apre un file salvato da Microsoft Project come Formato XML (*.xml)">
              Importa da Project…
            </button>
            <button onClick={exportXml} title="Salva in Formato XML, apribile con Microsoft Project">
              Esporta per Project
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              hidden
              onChange={(e) => {
                openFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <input
              ref={xmlRef}
              type="file"
              accept=".xml"
              hidden
              onChange={(e) => {
                importXml(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <span className="group-label">File</span>
          </div>
          <div className="group">
            <button disabled={!canUndo} onClick={undo} title="Annulla (Ctrl+Z)">
              ↶
            </button>
            <button disabled={!canRedo} onClick={redo} title="Ripeti (Ctrl+Y)">
              ↷
            </button>
            <span className="group-label">Modifica</span>
          </div>
          {view === 'uso' && (
            <div className="group">
              <select value={zoom} onChange={(e) => setZoom(e.target.value as Zoom)} title="Periodo">
                <option value="giorni">Giorni</option>
                <option value="settimane">Settimane</option>
                <option value="mesi">Mesi</option>
              </select>
              <span className="group-label">Scala</span>
            </div>
          )}
          {view === 'gantt' && (
            <>
              <div className="group">
                <button onClick={addTask} title="Inserisci attività (Ins)">
                  + Attività
                </button>
                <button disabled={!hasSel} onClick={removeSelected} title="Elimina (Canc)">
                  Elimina
                </button>
                <button disabled={!hasSel} onClick={() => apply((p) => outdentTasks(p, selectedInOrder))} title="Riduci rientro (Alt+Maiusc+←)">
                  ⇤
                </button>
                <button disabled={!hasSel} onClick={() => apply((p) => indentTasks(p, selectedInOrder))} title="Aumenta rientro (Alt+Maiusc+→)">
                  ⇥
                </button>
                <button disabled={selectedInOrder.length < 2} onClick={() => apply((p) => linkTasks(p, selectedInOrder))} title="Collega attività FI (Ctrl+F2)">
                  🔗 Collega
                </button>
                <button disabled={!hasSel} onClick={() => apply((p) => unlinkTasks(p, selectedInOrder))} title="Scollega attività">
                  Scollega
                </button>
                <button disabled={selectedInOrder.length !== 1} onClick={() => setInfoTask(selectedInOrder[0])}>
                  Informazioni
                </button>
                <span className="group-label">Attività</span>
              </div>
              <div className="group">
                <button
                  onClick={() => {
                    apply((p) => setBaseline(p, sched, todayISO()));
                    setNotice(`Baseline ${withBaseline ? 'aggiornata' : 'impostata'} al ${formatDateIT(todayISO())}`);
                  }}
                  title="Salva le date attuali come piano di riferimento (annullabile con Ctrl+Z)"
                >
                  {withBaseline ? 'Aggiorna baseline' : 'Imposta baseline'}
                </button>
                <button
                  disabled={!withBaseline}
                  onClick={() => {
                    apply((p) => clearBaseline(p));
                    setNotice('Baseline cancellata');
                  }}
                >
                  Cancella baseline
                </button>
                <span className="group-label">Baseline</span>
              </div>
              <div className="group">
                <select value={zoom} onChange={(e) => setZoom(e.target.value as Zoom)} title="Scala cronologica">
                  <option value="giorni">Giorni</option>
                  <option value="settimane">Settimane</option>
                  <option value="mesi">Mesi</option>
                </select>
                <label className="check">
                  <input type="checkbox" checked={showCritical} onChange={(e) => setShowCritical(e.target.checked)} /> Attività critiche
                </label>
                <span className="group-label">Formato</span>
              </div>
            </>
          )}
          {view !== 'risorse' && (
            <div className="group">
              <button
                onClick={() => {
                  const before = sched.projectFinish;
                  const res = levelResources(project);
                  if (res.moved === 0 && !project.tasks.some((t) => t.levelingDelay)) {
                    setNotice(res.unresolved.length ? `Livellamento: ${res.unresolved.join('; ')}` : 'Livellamento: nessuna sovrallocazione da risolvere');
                    return;
                  }
                  apply(() => res.project);
                  const after = schedule(res.project).projectFinish;
                  setNotice(
                    `Livellamento: ${res.moved === 1 ? '1 attività ritardata' : `${res.moved} attività ritardate`}, fine progetto ${
                      after === before ? `invariata (${formatDateIT(after)})` : `da ${formatDateIT(before)} a ${formatDateIT(after)}`
                    }${res.unresolved.length ? `. Da verificare: ${res.unresolved.join('; ')}` : ''}`,
                  );
                }}
                title="Ritarda le attività che sovrallocano le risorse di lavoro (annullabile con Ctrl+Z)"
              >
                Livella risorse
              </button>
              <button
                disabled={!project.tasks.some((t) => t.levelingDelay)}
                onClick={() => {
                  apply((p) => clearLeveling(p));
                  setNotice('Livellamento cancellato');
                }}
                title="Toglie il ritardo di livellamento da tutte le attività"
              >
                Cancella livellamento
              </button>
              <span className="group-label">Livellamento</span>
            </div>
          )}
          <div className="group">
            <button onClick={() => setProjectDialog(true)}>Informazioni progetto</button>
            <span className="group-label">Progetto</span>
          </div>
        </div>
      </header>

      <div className="print-header">
        <strong>{project.name}</strong>
        <span>
          Inizio {formatDateIT(sched.projectStart)} · Fine {formatDateIT(sched.projectFinish)} · Durata {formatDuration(sched.projectDuration)}
        </span>
        <span>Stampato il {formatDateIT(todayISO())}</span>
      </div>
      <div className="main">
        <nav className="view-bar">
          <button className={view === 'gantt' ? 'active' : ''} onClick={() => setView('gantt')}>
            Diagramma di Gantt
          </button>
          <button className={view === 'risorse' ? 'active' : ''} onClick={() => setView('risorse')}>
            Foglio risorse
          </button>
          <button className={view === 'uso' ? 'active' : ''} onClick={() => setView('uso')}>
            Uso risorse
          </button>
        </nav>
        {view === 'gantt' ? (
          <div className="split" onMouseDown={(e) => e.target === e.currentTarget && setSelected(new Set())}>
            <div className="sticky-left" style={{ width: tableWidth(printCompact, withBaseline) }}>
              <TaskTable
                project={project}
                sched={sched}
                rows={rows}
                selected={selected}
                collapsed={collapsed}
                issuesByTask={issuesByTask}
                onSelect={onSelect}
                onOpenInfo={setInfoTask}
                onToggleCollapse={(id) => {
                  const s = new Set(collapsed);
                  if (s.has(id)) s.delete(id);
                  else s.add(id);
                  setCollapsed(s);
                }}
                apply={apply}
                compact={printCompact}
                variance={variance}
              />
              {project.tasks.length === 0 && <div className="empty">Nessuna attività. Premi "+ Attività" o il tasto Ins.</div>}
            </div>
            <Gantt project={project} sched={sched} rows={rows} selected={selected} zoom={zoom} showCritical={showCritical} showBaseline={withBaseline} onSelect={onSelect} />
          </div>
        ) : view === 'risorse' ? (
          <ResourceSheet project={project} sched={sched} apply={apply} />
        ) : (
          <ResourceUsage project={project} sched={sched} zoom={zoom} />
        )}
      </div>

      <footer className="status-bar">
        <span>Inizio: {formatDateIT(sched.projectStart)}</span>
        <span>Fine: {formatDateIT(sched.projectFinish)}</span>
        <span>Durata: {formatDuration(sched.projectDuration)}</span>
        {finishVar !== null && (
          <span className={finishVar > 0 ? 'warn' : ''} title={project.baselineSavedOn ? `Baseline del ${formatDateIT(project.baselineSavedOn)}` : undefined}>
            Rispetto alla baseline: {finishVar > 0 ? `+${finishVar} g` : finishVar < 0 ? `${finishVar} g` : 'in linea'}
          </span>
        )}
        <span>Attività: {project.tasks.length}</span>
        <span>Costo: {formatCurrency(totalCost)}</span>
        {fileError && <span className="warn">⚠ {fileError}</span>}
        {notice && (
          <span className="notice" onClick={() => setNotice('')} title="Clic per chiudere">
            {notice}
          </span>
        )}
        {globalIssues.map((i, k) => (
          <span key={k} className="warn">
            ⚠ {i.message}
          </span>
        ))}
        <span className="spacer" />
        <span className="muted">{savedTo ? `Salvato in ${savedTo}` : window.mwDesktop ? 'Salvataggio automatico attivo' : 'Salvataggio automatico nel browser'}</span>
      </footer>

      {infoTask !== null && project.tasks.some((t) => t.id === infoTask) && (
        <TaskInfoDialog key={infoTask} project={project} sched={sched} taskId={infoTask} onClose={() => setInfoTask(null)} apply={apply} />
      )}
      {importReport && (
        <div className="modal-backdrop" onMouseDown={() => setImportReport(null)}>
          <div className="modal" style={{ width: 520 }} onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-title">Importazione da Microsoft Project</div>
            <div className="tab-body" style={{ minHeight: 0 }}>
              <p>
                Importato <strong>{importReport.name}</strong>: {importReport.tasks} attività e {importReport.resources} risorse. Con Ctrl+Z torni al progetto
                precedente.
              </p>
              {importReport.warnings.length > 0 ? (
                <>
                  <p>Da controllare:</p>
                  <ul className="import-warnings">
                    {importReport.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>Nessuna semplificazione necessaria.</p>
              )}
            </div>
            <div className="modal-actions">
              <button className="primary" onClick={() => setImportReport(null)}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}
      {printDialog && <PrintDialog canExportPdf={!!window.mwDesktop?.exportPdf} onPrint={runPrint} onClose={() => setPrintDialog(false)} />}
      {projectDialog && <ProjectDialog project={project} onClose={() => setProjectDialog(false)} apply={apply} />}
    </div>
  );
}
