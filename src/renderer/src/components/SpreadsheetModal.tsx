import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FilePlus2, Plus, Trash2, Upload, X } from 'lucide-react';
import type { SheetTab, SpreadsheetData } from '../../../shared/types';
import type { Translate } from '../i18n';
import { api } from '../api';
import { computeSheet, evaluateCell, parseCsv, parseCellKey, cellKey, columnLabel, SHEET_COLS, SHEET_ROWS, toCsv } from '../lib/sheet';

function newSheet(index: number): SheetTab {
  return {
    id: `sheet-${Math.random().toString(36).slice(2, 10)}`,
    name: `Sheet ${index}`,
    cells: {},
  };
}

export function SpreadsheetModal(props: { t: Translate; onClose: () => void }) {
  const { t } = props;
  const [data, setData] = useState<SpreadsheetData | null>(null);
  const [selected, setSelected] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [editing, setEditing] = useState<{ row: number; col: number; value: string } | null>(null);
  const [formulaText, setFormulaText] = useState('');
  const [renamingTab, setRenamingTab] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const gridRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    void api.sheet.load().then(setData);
  }, []);

  const activeSheet = data?.sheets.find((s) => s.id === data.activeSheetId) ?? data?.sheets[0] ?? null;

  const persist = useCallback((next: SpreadsheetData) => {
    setData(next);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void api.sheet.save(next);
    }, 400);
  }, []);

  useEffect(() => {
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, []);

  const computed = useMemo(() => (activeSheet ? computeSheet(activeSheet) : {}), [activeSheet]);

  const selectedKey = cellKey(selected.row, selected.col);
  const rawSelected = activeSheet?.cells[selectedKey] ?? '';

  useEffect(() => {
    if (!editing) setFormulaText(rawSelected);
  }, [rawSelected, editing]);

  const updateCell = (row: number, col: number, value: string) => {
    if (!data || !activeSheet) return;
    const key = cellKey(row, col);
    const nextCells = { ...activeSheet.cells };
    if (value === '') delete nextCells[key];
    else nextCells[key] = value;
    const nextSheets = data.sheets.map((sheet) =>
      sheet.id === activeSheet.id ? { ...sheet, cells: nextCells } : sheet,
    );
    persist({ ...data, sheets: nextSheets });
  };

  const commitEdit = (move?: 'down' | 'right' | 'left' | 'up') => {
    if (!editing) return;
    updateCell(editing.row, editing.col, editing.value);
    const { row, col } = editing;
    setEditing(null);
    if (move === 'down') setSelected({ row: Math.min(SHEET_ROWS - 1, row + 1), col });
    else if (move === 'up') setSelected({ row: Math.max(0, row - 1), col });
    else if (move === 'right') setSelected({ row, col: Math.min(SHEET_COLS - 1, col + 1) });
    else if (move === 'left') setSelected({ row, col: Math.max(0, col - 1) });
    setTimeout(() => gridRef.current?.focus(), 0);
  };

  const startEditing = (initial?: string) => {
    const value = initial !== undefined ? initial : rawSelected;
    setEditing({ row: selected.row, col: selected.col, value });
    setTimeout(() => {
      inputRef.current?.focus();
      if (initial === undefined) inputRef.current?.select();
    }, 0);
  };

  const addSheet = () => {
    if (!data) return;
    const sheet = newSheet(data.sheets.length + 1);
    persist({ ...data, sheets: [...data.sheets, sheet], activeSheetId: sheet.id });
    setSelected({ row: 0, col: 0 });
  };

  const deleteSheet = (id: string) => {
    if (!data || data.sheets.length <= 1) return;
    const sheets = data.sheets.filter((s) => s.id !== id);
    persist({ ...data, sheets, activeSheetId: data.activeSheetId === id ? sheets[0].id : data.activeSheetId });
  };

  const handleGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const { row, col } = selected;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelected({ row: Math.min(SHEET_ROWS - 1, row + 1), col });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelected({ row: Math.max(0, row - 1), col });
    } else if (event.key === 'ArrowRight' || event.key === 'Tab') {
      event.preventDefault();
      setSelected({ row, col: Math.min(SHEET_COLS - 1, col + 1) });
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setSelected({ row, col: Math.max(0, col - 1) });
    } else if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault();
      startEditing();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      updateCell(row, col, '');
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      startEditing(event.key);
    }
  };

  const exportCsv = async () => {
    if (!activeSheet) return;
    let maxRow = 0;
    let maxCol = 0;
    for (const key of Object.keys(activeSheet.cells)) {
      const pos = parseCellKey(key);
      if (!pos) continue;
      maxRow = Math.max(maxRow, pos.row);
      maxCol = Math.max(maxCol, pos.col);
    }
    const grid: string[][] = [];
    for (let r = 0; r <= maxRow; r++) {
      const row: string[] = [];
      for (let c = 0; c <= maxCol; c++) {
        const value = evaluateCell(activeSheet.cells, cellKey(r, c));
        row.push(value instanceof Error ? value.message : String(value));
      }
      grid.push(row);
    }
    await api.sheet.exportData(toCsv(grid), `${activeSheet.name || 'sheet'}.csv`);
  };

  const importFile = async () => {
    if (!data || !activeSheet) return;
    const result = await api.sheet.importData();
    if (!result.ok || !result.content) return;
    const name = (result.name ?? '').toLowerCase();
    if (name.endsWith('.json')) {
      try {
        const parsed = JSON.parse(result.content) as unknown;
        if (parsed && typeof parsed === 'object' && Array.isArray((parsed as SpreadsheetData).sheets)) {
          persist(parsed as SpreadsheetData);
          return;
        }
        if (Array.isArray(parsed) && Array.isArray(parsed[0])) {
          const cells: Record<string, string> = {};
          (parsed as string[][]).forEach((row, r) =>
            row.forEach((value, c) => {
              if (value !== '' && value !== null && value !== undefined) cells[cellKey(r, c)] = String(value);
            }),
          );
          const nextSheets = data.sheets.map((sheet) =>
            sheet.id === activeSheet.id ? { ...sheet, cells } : sheet,
          );
          persist({ ...data, sheets: nextSheets });
          return;
        }
      } catch {
        /* fall through to CSV */
      }
    }
    const rows = parseCsv(result.content);
    const cells: Record<string, string> = {};
    rows.forEach((row, r) =>
      row.forEach((value, c) => {
        if (value !== '') cells[cellKey(r, c)] = value;
      }),
    );
    const nextSheets = data.sheets.map((sheet) => (sheet.id === activeSheet.id ? { ...sheet, cells } : sheet));
    persist({ ...data, sheets: nextSheets });
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal sheet-modal" role="dialog" aria-modal="true" aria-label={t('sheetTitle')}>
        <header className="modal-header">
          <h2>{t('sheetTitle')}</h2>
          <div className="sheet-toolbar">
            <button className="btn small" onClick={() => void importFile()}>
              <Upload size={14} /> {t('sheetImport')}
            </button>
            <button className="btn small" onClick={() => void exportCsv()}>
              <Download size={14} /> {t('sheetExport')}
            </button>
            <button className="icon-btn" onClick={props.onClose} aria-label={t('close')}>
              <X size={18} />
            </button>
          </div>
        </header>

        {!data || !activeSheet ? (
          <div className="modal-body">
            <p className="muted center">Loading…</p>
          </div>
        ) : (
          <>
            <div className="sheet-tabs">
              {data.sheets.map((sheet) => (
                <div key={sheet.id} className={`sheet-tab ${sheet.id === activeSheet.id ? 'active' : ''}`}>
                  {renamingTab === sheet.id ? (
                    <input
                      className="sheet-tab-input"
                      value={renameValue}
                      autoFocus
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => {
                        if (renameValue.trim()) {
                          persist({
                            ...data,
                            sheets: data.sheets.map((s) => (s.id === sheet.id ? { ...s, name: renameValue.trim() } : s)),
                          });
                        }
                        setRenamingTab(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') setRenamingTab(null);
                      }}
                    />
                  ) : (
                    <button
                      className="sheet-tab-label"
                      onClick={() => {
                        persist({ ...data, activeSheetId: sheet.id });
                        setSelected({ row: 0, col: 0 });
                        setEditing(null);
                      }}
                      onDoubleClick={() => {
                        setRenamingTab(sheet.id);
                        setRenameValue(sheet.name);
                      }}
                      title={sheet.name}
                    >
                      {sheet.name}
                    </button>
                  )}
                  {data.sheets.length > 1 && (
                    <button className="sheet-tab-close" onClick={() => deleteSheet(sheet.id)} aria-label={t('delete')}>
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}
              <button className="icon-btn small" onClick={addSheet} title={t('sheetAddTab')} aria-label={t('sheetAddTab')}>
                <Plus size={15} />
              </button>
            </div>

            <div className="formula-bar">
              <span className="formula-ref">{selectedKey}</span>
              <span className="formula-fx">fx</span>
              <input
                className="formula-input"
                value={editing ? editing.value : formulaText}
                placeholder={t('sheetFormulaHint')}
                onChange={(e) => {
                  setFormulaText(e.target.value);
                  if (editing) setEditing({ ...editing, value: e.target.value });
                  else setEditing({ row: selected.row, col: selected.col, value: e.target.value });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitEdit('down');
                  if (e.key === 'Escape') {
                    setEditing(null);
                    setFormulaText(rawSelected);
                    gridRef.current?.focus();
                  }
                }}
              />
            </div>

            <div className="sheet-grid-wrap" ref={gridRef} tabIndex={0} onKeyDown={handleGridKeyDown}>
              <table className="sheet-table">
                <thead>
                  <tr>
                    <th className="corner" />
                    {Array.from({ length: SHEET_COLS }, (_, col) => (
                      <th key={col} className={selected.col === col ? 'active-head' : ''}>
                        {columnLabel(col)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: SHEET_ROWS }, (_, row) => (
                    <tr key={row}>
                      <th className={selected.row === row ? 'active-head' : ''}>{row + 1}</th>
                      {Array.from({ length: SHEET_COLS }, (_, col) => {
                        const key = cellKey(row, col);
                        const isSelected = selected.row === row && selected.col === col;
                        const isEditing = editing && editing.row === row && editing.col === col;
                        const display = computed[key] ?? '';
                        return (
                          <td
                            key={col}
                            className={`${isSelected ? 'selected' : ''} ${isEditing ? 'editing' : ''} ${
                              activeSheet.cells[key]?.startsWith('=') ? 'formula' : ''
                            }`}
                            onClick={() => {
                              if (editing) commitEdit();
                              setSelected({ row, col });
                            }}
                            onDoubleClick={() => {
                              setSelected({ row, col });
                              setEditing({ row, col, value: activeSheet.cells[key] ?? '' });
                              setTimeout(() => {
                                inputRef.current?.focus();
                                inputRef.current?.select();
                              }, 0);
                            }}
                          >
                            {isEditing ? (
                              <input
                                ref={inputRef}
                                className="cell-input"
                                value={editing?.value ?? ''}
                                onChange={(e) => setEditing({ row, col, value: e.target.value })}
                                onBlur={() => commitEdit()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitEdit(e.shiftKey ? 'up' : 'down');
                                  } else if (e.key === 'Tab') {
                                    e.preventDefault();
                                    commitEdit(e.shiftKey ? 'left' : 'right');
                                  } else if (e.key === 'Escape') {
                                    setEditing(null);
                                    gridRef.current?.focus();
                                  }
                                }}
                              />
                            ) : (
                              <span className={display.startsWith('#') ? 'cell-error' : ''}>{display}</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
