import { BrowserWindow, app, dialog } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { SheetTab, SpreadsheetData } from '../shared/types';
import type { IpcResult } from '../shared/api';
import { JsonStore } from './store';

function defaultSheet(): SheetTab {
  return { id: `sheet-${crypto.randomUUID().slice(0, 8)}`, name: 'Sheet 1', cells: {} };
}

function defaultSpreadsheet(): SpreadsheetData {
  const sheet = defaultSheet();
  return { sheets: [sheet], activeSheetId: sheet.id };
}

function normalizeSpreadsheet(raw: unknown): SpreadsheetData {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<SpreadsheetData>;
  const sheets: SheetTab[] = Array.isArray(input.sheets)
    ? input.sheets
        .filter((sheet) => sheet && typeof sheet === 'object')
        .map((sheet, index) => {
          const inputSheet = sheet as Partial<SheetTab>;
          const cells: Record<string, string> = {};
          if (inputSheet.cells && typeof inputSheet.cells === 'object') {
            for (const [key, value] of Object.entries(inputSheet.cells)) {
              if (typeof value === 'string' && value !== '') cells[key] = value;
            }
          }
          return {
            id: typeof inputSheet.id === 'string' ? inputSheet.id : `sheet-${index + 1}`,
            name: typeof inputSheet.name === 'string' && inputSheet.name ? inputSheet.name : `Sheet ${index + 1}`,
            cells,
          };
        })
    : [];
  const finalSheets = sheets.length > 0 ? sheets : [defaultSheet()];
  const activeSheetId =
    typeof input.activeSheetId === 'string' && finalSheets.some((sheet) => sheet.id === input.activeSheetId)
      ? input.activeSheetId
      : finalSheets[0].id;
  return { sheets: finalSheets, activeSheetId };
}

export class SpreadsheetManager {
  private store: JsonStore<SpreadsheetData>;

  constructor(private getWindow: () => BrowserWindow | null) {
    this.store = new JsonStore<SpreadsheetData>('spreadsheet.json', defaultSpreadsheet, normalizeSpreadsheet);
  }

  load(): SpreadsheetData {
    return this.store.get();
  }

  save(data: SpreadsheetData): void {
    this.store.set(normalizeSpreadsheet(data));
  }

  async exportData(content: string, defaultName: string): Promise<IpcResult & { path?: string }> {
    const win = this.getWindow();
    const result = await dialog.showSaveDialog(win as BrowserWindow, {
      title: 'Export spreadsheet',
      defaultPath: defaultName || 'spreadsheet.csv',
      filters: [
        { name: 'CSV', extensions: ['csv'] },
        { name: 'JSON', extensions: ['json'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePath) return { ok: true, canceled: true };
    try {
      await fs.writeFile(result.filePath, content, 'utf8');
      return { ok: true, path: result.filePath };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  }

  async importData(): Promise<IpcResult & { content?: string; name?: string }> {
    const win = this.getWindow();
    const result = await dialog.showOpenDialog(win as BrowserWindow, {
      title: 'Import spreadsheet',
      properties: ['openFile'],
      filters: [
        { name: 'Spreadsheet files', extensions: ['csv', 'json', 'txt'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return { ok: true, canceled: true };
    try {
      const filePath = result.filePaths[0];
      const content = await fs.readFile(filePath, 'utf8');
      return { ok: true, content, name: filePath.split(/[\\/]/).pop() ?? 'import' };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  }
}

export const defaultSpreadsheetData = defaultSpreadsheet;
export const appUserData = () => app.getPath('userData');
