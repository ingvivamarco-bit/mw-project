import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteTasks,
  formatCurrency,
  formatDateIT,
  formatDuration,
  indentTasks,
  insertTask,
  linkTasks,
  outdentTasks,
  schedule,
  exportMSPDI,
  importMSPDI,
  levelResources,
  WorkCalendar,
  formatRelativeDay,
  todayISO,
  setBaseline,
  clearBaseline,
  hasBaseline,
  baselineVariance,
  projectFinishVariance,
  clearLeveling,
  unlinkTasks,
  type Task,
} from '../engine';
import { downloadProject, fileBaseName, folderOf, loadOpenedFile, pdfBaseName, readProjectFile, saveTextFile, storeOpenedFile, stripFileName, useProjectStore } from './store';
import { TaskTable, tableWidth, layoutOf } from './TaskTable';
import { PrintDialog, type PrintRequest } from './PrintDialog';
import { NewProjectDialog, nextMonday } from './NewProjectDialog';
import { CostView } from './CostView';
import { pageSizeMm, preparePrint } from './print';
import { Gantt, type Zoom } from './Gantt';
import { ResourceSheet } from './ResourceSheet';
import { ResourceUsage } from './ResourceUsage';
import { TaskInfoDialog } from './TaskInfoDialog';
import { ProjectDialog } from './ProjectDialog';

type View = 'gantt' | 'risorse' | 'uso' | 'costi';

/** Altezza in px del cartiglio e della legenda di stampa (nascosti a video), per il calcolo della scala. */
function measurePrintHeader(): number {
  const el = document.querySelector('.print-header') as HTMLElement | null;
  if (!el) return 0;
  const old = el.getAttribute('style');
  el.setAttribute('style', 'display:flex; position:absolute; visibility:hidden; left:0; top:0; width:1400px');
  const h = el.offsetHeight;
  if (old === null) el.removeAttribute('style');
  else el.setAttribute('style', old);
  return h;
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
  /** Nome (senza estensione) del file aperto o salvato, proposto in Salva ed Esporta. */
  const [openedFile, setOpenedFileState] = useState<string | null>(() => loadOpenedFile().name);
  /** Cartella del file aperto o salvato (versione desktop): proposta in Salva, Esporta e Salva PDF. */
  const [openedFolder, setOpenedFolder] = useState<string | null>(() => loadOpenedFile().folder);
  /** Ricorda nome e, se noto, cartella del file. fullPath: percorso completo (desktop). */
  const setOpenedFile = (name: string | null, fullPath?: string | File) => {
    let folder = name === null ? null : openedFolder;
    if (fullPath instanceof File) {
      const p = window.mwDesktop?.pathForFile?.(fullPath);
      if (p) folder = folderOf(p);
    } else if (fullPath) folder = folderOf(fullPath) || folder;
    setOpenedFileState(name);
    setOpenedFolder(folder);
    storeOpenedFile(name, folder);
  };
  /** Azione che sostituisce il progetto aperto, in attesa di conferma. */
  const [confirmReplace, setConfirmReplace] = useState<{
    label: string;
    run: () => void;
  } | null>(null);
  const askReplace = (label: string, run: () => void) => {
    if (project.tasks.length === 0) run();
    else setConfirmReplace({ label, run });
  };
  const [printDialog, setPrintDialog] = useState(false);
  const [printCompact, setPrintCompact] = useState(false);
  const [printTitleBlock, setPrintTitleBlock] = useState(true);
  const [printLegend, setPrintLegend] = useState(true);
  const [newDialog, setNewDialog] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const xmlRef = useRef<HTMLInputElement>(null);
  const [importReport, setImportReport] = useState<{
    name: string;
    tasks: number;
    resources: number;
    warnings: string[];
  } | null>(null);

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
      const path = await downloadProject(project, fileBaseName(project, openedFile), openedFolder);
      if (path) {
        setSavedTo(path);
        setOpenedFile(stripFileName(path), path);
      }
      setFileError('');
    } catch (err) {
      setFileError(`Salvataggio non riuscito: ${(err as Error).message}`);
    }
  };

  const runPrint = (opts: PrintRequest, mode: 'print' | 'pdf') => {
    setPrintDialog(false);
    setPrintCompact(opts.compact);
    setPrintTitleBlock(opts.showTitleBlock);
    setPrintLegend(opts.showLegend);
    if (JSON.stringify(opts.titleBlock) !== JSON.stringify(project.titleBlock ?? {})) apply((p) => ({ ...p, titleBlock: opts.titleBlock }));
    // Attende che la tabella sia ridisegnata con le colonne scelte prima di misurare.
    setTimeout(async () => {
      const gantt = document.querySelector('.gantt-body');
      const width = tableWidth(layoutOf(project, opts.compact, withBaseline)) + (gantt ? Number(gantt.getAttribute('width')) : 0);
      const split = document.querySelector('.split') as HTMLElement | null;
      // Altezza del contenuto (righe e intestazioni) e spazio del cartiglio e della legenda, che non vengono ridotti.
      const height = split ? split.scrollHeight : 0;
      const restore = preparePrint(opts, width, height, measurePrintHeader() + 16);
      const done = () => {
        restore();
        setPrintCompact(false);
      };
      try {
        if (mode === 'pdf' && window.mwDesktop?.exportPdf) {
          const size = pageSizeMm(opts.paper, opts.orientation);
          const path = await window.mwDesktop.exportPdf(`${pdfBaseName({ ...project, titleBlock: opts.titleBlock }, openedFile)}.pdf`, { widthMm: size.width, heightMm: size.height }, openedFolder);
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
      setImportReport({
        name: f.name,
        tasks: p.tasks.length,
        resources: p.resources.length,
        warnings,
      });
      setOpenedFile(stripFileName(f.name), f);
    } catch (err) {
      setFileError((err as Error).message);
    }
  };

  const exportXml = async () => {
    try {
      const name = `${fileBaseName(project, openedFile)}.xml`;
      const path = await saveTextFile(name, exportMSPDI(project), 'XML di Microsoft Project', 'xml', 'application/xml', openedFolder);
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
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || infoTask !== null || projectDialog || printDialog || importReport || confirmReplace || newDialog) return;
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
      setOpenedFile(stripFileName(f.name), f);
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

  /** Cambia un'opzione di visualizzazione salvata nel progetto (annullabile). */
  const setView_ = (patch: Partial<NonNullable<typeof project.view>>) =>
    apply((p) => {
      const view = { ...p.view, ...patch };
      for (const k of Object.keys(view) as (keyof typeof view)[]) if (view[k] === undefined) delete view[k];
      return { ...p, view: Object.keys(view).length ? view : undefined };
    });
  const relative = !!project.view?.relativeDays;
  const projCal = useMemo(() => new WorkCalendar(project.calendar, project.start), [project.calendar, project.start]);
  const showDate = (iso: string) => (relative ? formatRelativeDay(projCal.indexOnOrAfter(iso)) : formatDateIT(iso));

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
            <button onClick={() => setNewDialog(true)} title="Nuovo progetto: vuoto, da file o da un modello">
              Nuovo…
            </button>
            <button onClick={() => askReplace('Aprire un altro progetto', () => fileRef.current?.click())}>Apri…</button>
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
            <button onClick={() => askReplace('Importare un file di Microsoft Project', () => xmlRef.current?.click())} title="Apre un file salvato da Microsoft Project come Formato XML (*.xml)">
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
                <label className="check" title="Mostra i collegamenti nel Gantt; togliendo la spunta le frecce spariscono ma i predecessori restano">
                  <input type="checkbox" checked={!project.view?.hideLinks} onChange={(e) => setView_({ hideLinks: !e.target.checked || undefined })} /> Frecce
                </label>
                <label className="check" title="Cronoprogramma senza date: giorni lavorativi da inizio lavori (g1, g2…) e scala in settimane">
                  <input type="checkbox" checked={!!project.view?.relativeDays} onChange={(e) => setView_({ relativeDays: e.target.checked || undefined })} /> Giorni da inizio lavori
                </label>
                <label className="check" title="Nome attività su due righe">
                  <input type="checkbox" checked={!!project.view?.wrapNames} onChange={(e) => setView_({ wrapNames: e.target.checked || undefined })} /> Nomi a capo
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

      {(printTitleBlock || printLegend) && (
        <div className="print-header title-block">
          {printTitleBlock && (
            <>
              <table className="tb-table">
                <tbody>
                  <tr>
                    <th>Codice</th>
                    <td className="tb-code">{project.titleBlock?.code || '—'}</td>
                    <th>Rev.</th>
                    <td>{project.titleBlock?.revision || '—'}</td>
                    <th>Data</th>
                    <td>{project.titleBlock?.date ? formatDateIT(project.titleBlock.date) : formatDateIT(todayISO())}</td>
                  </tr>
                  <tr>
                    <th>Titolo</th>
                    <td colSpan={3} className="tb-title">
                      {project.titleBlock?.title || project.name}
                    </td>
                    <th>Firma</th>
                    <td className="tb-sign">{project.titleBlock?.signature ?? ''}</td>
                  </tr>
                  <tr>
                    <th>Durata</th>
                    <td colSpan={5}>
                      {relative
                        ? `${sched.projectDuration} giorni lavorativi (da g1 a g${sched.projectDuration})`
                        : `${formatDuration(sched.projectDuration)} · dal ${formatDateIT(sched.projectStart)} al ${formatDateIT(sched.projectFinish)}`}
                    </td>
                  </tr>
                </tbody>
              </table>
            </>
          )}
          {printLegend && (
            <>
              <div className="legend">
                <strong>Legenda</strong>
                <span>
                  <i className="lg-bar" /> Attività
                </span>
                {showCritical && (
                  <span>
                    <i className="lg-bar critical" /> Attività critica
                  </span>
                )}
                <span>
                  <i className="lg-summary" /> Riepilogo
                </span>
                <span>
                  <i className="lg-milestone" /> Cardine
                </span>
                {withBaseline && (
                  <span>
                    <i className="lg-baseline" /> Baseline
                  </span>
                )}
                {!project.view?.hideLinks && (
                  <span>
                    <i className="lg-link" /> Collegamento
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      )}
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
          <button className={view === 'costi' ? 'active' : ''} onClick={() => setView('costi')}>
            Costi
          </button>
        </nav>
        {view === 'gantt' ? (
          <div className="split" onMouseDown={(e) => e.target === e.currentTarget && setSelected(new Set())}>
            <div
              className="sticky-left"
              style={{
                width: 'max-content',
                minWidth: tableWidth(layoutOf(project, printCompact, withBaseline)),
              }}
            >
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
        ) : view === 'costi' ? (
          <CostView project={project} sched={sched} apply={apply} />
        ) : (
          <ResourceUsage project={project} sched={sched} zoom={zoom} />
        )}
      </div>

      <footer className="status-bar">
        <span>Inizio: {showDate(sched.projectStart)}</span>
        <span>Fine: {showDate(sched.projectFinish)}</span>
        <span>Durata: {formatDuration(sched.projectDuration)}</span>
        {finishVar !== null && (
          <span className={finishVar > 0 ? 'warn' : ''} title={project.baselineSavedOn ? `Baseline del ${formatDateIT(project.baselineSavedOn)}` : undefined}>
            Rispetto alla baseline: {finishVar > 0 ? `+${finishVar} g` : finishVar < 0 ? `${finishVar} g` : 'in linea'}
          </span>
        )}
        <span>Attività: {project.tasks.length}</span>
        {(totalCost > 0 || project.resources.length > 0) && <span>Costo: {formatCurrency(totalCost)}</span>}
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
                Importato <strong>{importReport.name}</strong>: {importReport.tasks} attività e {importReport.resources} risorse. Con Ctrl+Z torni al progetto precedente.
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
      {newDialog && (
        <NewProjectDialog
          replacing={project.tasks.length > 0}
          defaultStart={nextMonday(todayISO())}
          onCreate={(p) => {
            setNewDialog(false);
            apply(() => p);
            setOpenedFile(null);
            setCollapsed(new Set());
          }}
          onOpenFile={() => {
            setNewDialog(false);
            fileRef.current?.click();
          }}
          onImportXml={() => {
            setNewDialog(false);
            xmlRef.current?.click();
          }}
          onClose={() => setNewDialog(false)}
        />
      )}
      {confirmReplace && (
        <div className="modal-backdrop" onMouseDown={() => setConfirmReplace(null)}>
          <div className="modal" style={{ width: 460 }} onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-title">{confirmReplace.label}</div>
            <div className="tab-body" style={{ minHeight: 0 }}>
              <p>
                Il progetto aperto, <strong>{project.name}</strong>, verrà sostituito. Se non l'hai salvato puoi recuperarlo subito dopo con Ctrl+Z.
              </p>
            </div>
            <div className="modal-actions">
              <button
                className="primary"
                onClick={() => {
                  const run = confirmReplace.run;
                  setConfirmReplace(null);
                  run();
                }}
              >
                Continua
              </button>
              <button onClick={() => setConfirmReplace(null)}>Annulla</button>
            </div>
          </div>
        </div>
      )}
      {printDialog && <PrintDialog projectName={project.name} titleBlock={project.titleBlock} canExportPdf={!!window.mwDesktop?.exportPdf} onPrint={runPrint} onClose={() => setPrintDialog(false)} />}
      {projectDialog && <ProjectDialog project={project} onClose={() => setProjectDialog(false)} apply={apply} />}
    </div>
  );
}
