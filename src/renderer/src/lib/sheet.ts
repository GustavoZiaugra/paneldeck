import type { SheetTab } from '../../../shared/types';

export const SHEET_ROWS = 100;
export const SHEET_COLS = 26;

export function columnLabel(index: number): string {
  let n = index + 1;
  let label = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

export function cellKey(row: number, col: number): string {
  return `${columnLabel(col)}${row + 1}`;
}

export function parseCellKey(key: string): { row: number; col: number } | null {
  const match = /^([A-Z]+)(\d+)$/.exec(key.toUpperCase());
  if (!match) return null;
  let col = 0;
  for (const ch of match[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  const row = Number(match[2]);
  if (row < 1) return null;
  return { row: row - 1, col: col - 1 };
}

type Node =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'ref'; key: string }
  | { kind: 'range'; start: string; end: string }
  | { kind: 'unary'; op: string; value: Node }
  | { kind: 'binary'; op: string; left: Node; right: Node }
  | { kind: 'call'; name: string; args: Node[] };

type EvalResult = CellValue | Error | Array<CellValue | Error>;

type Token = string;

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  const pattern =
    /\s*("(?:[^"]|"")*"|'(?:[^']|'')*'|\$?[A-Za-z_][A-Za-z0-9_.$]*|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|<=|>=|<>|[+\-*/^&=<>():;,!%])/gy;
  let index = 0;
  while (index < input.length) {
    if (!input.slice(index).trim()) break;
    pattern.lastIndex = index;
    const match = pattern.exec(input);
    if (!match) throw new Error('#ERROR!');
    tokens.push(match[1]);
    index = pattern.lastIndex;
  }
  return tokens;
}

function parseFormula(input: string): Node {
  const tokens = tokenize(input);
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const expect = (value: string) => {
    if (next() !== value) throw new Error('#ERROR!');
  };
  const precedence: Record<string, number> = {
    '=': 1,
    '<>': 1,
    '<': 1,
    '>': 1,
    '<=': 1,
    '>=': 1,
    '&': 2,
    '+': 3,
    '-': 3,
    '*': 4,
    '/': 4,
    '^': 5,
  };

  const parsePrimary = (): Node => {
    const token = next();
    if (token === undefined) throw new Error('#ERROR!');
    if (token === '+' || token === '-') {
      return { kind: 'unary', op: token, value: parsePrimary() };
    }
    if (token === '(') {
      const inner = parseExpression(0);
      expect(')');
      return inner;
    }
    if (token.startsWith('"')) {
      return { kind: 'string', value: token.slice(1, -1).replace(/""/g, '"') };
    }
    if (/^(\d|\.\d)/.test(token)) {
      return { kind: 'number', value: Number(token) };
    }
    if (/^(TRUE|FALSE)$/i.test(token)) {
      return { kind: 'number', value: /^TRUE$/i.test(token) ? 1 : 0 };
    }
    if (peek() === '(') {
      next();
      const args: Node[] = [];
      if (peek() !== ')') {
        args.push(parseExpression(0));
        while (peek() === ';' || peek() === ',') {
          next();
          args.push(parseExpression(0));
        }
      }
      expect(')');
      return { kind: 'call', name: token.toUpperCase(), args };
    }
    const refToken = token.replace(/\$/g, '').toUpperCase();
    if (peek() === ':') {
      next();
      const endToken = (next() ?? '').replace(/\$/g, '').toUpperCase();
      return { kind: 'range', start: refToken, end: endToken };
    }
    if (!parseCellKey(refToken)) throw new Error('#NAME?');
    return { kind: 'ref', key: refToken };
  };

  const parseExpression = (minPrec: number): Node => {
    let left = parsePrimary();
    while (true) {
      const op = peek();
      if (!op || precedence[op] === undefined || precedence[op] < minPrec) break;
      next();
      const right = parseExpression(precedence[op] + (op === '^' ? 0 : 1));
      left = { kind: 'binary', op, left, right };
    }
    while (peek() === '%') {
      next();
      left = { kind: 'binary', op: '/', left, right: { kind: 'number', value: 100 } };
    }
    return left;
  };

  const result = parseExpression(0);
  if (pos !== tokens.length) throw new Error('#ERROR!');
  return result;
}

export type CellValue = number | string;

class Evaluator {
  private cache = new Map<string, CellValue | Error>();
  private visiting = new Set<string>();
  private operations = 0;

  constructor(private cells: Record<string, string>) {}

  evaluate(key: string): CellValue | Error {
    if (++this.operations > 100000) return new Error('#LIMIT!');
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;
    const raw = this.cells[key] ?? '';
    if (typeof raw !== 'string' || !raw.startsWith('=')) {
      return raw;
    }
    if (this.visiting.has(key)) return new Error('#CYCLE!');
    this.visiting.add(key);
    try {
      const ast = parseFormula(raw.slice(1));
      const value = this.evalNode(ast);
      const final = value instanceof Error ? value : this.scalar(value);
      this.cache.set(key, final);
      return final;
    } catch (error) {
      const result = error instanceof Error ? error : new Error('#ERROR!');
      this.cache.set(key, result);
      return result;
    } finally {
      this.visiting.delete(key);
    }
  }

  private scalar(value: EvalResult): CellValue | Error {
    if (value instanceof Error) return value;
    if (Array.isArray(value)) return value.length > 0 ? value[0] : 0;
    return value;
  }

  private toNumber(value: EvalResult): number | Error {
    const scalar = this.scalar(value);
    if (scalar instanceof Error) return scalar;
    if (scalar === '') return 0;
    if (typeof scalar === 'number') return scalar;
    const parsed = Number(scalar);
    return Number.isFinite(parsed) ? parsed : new Error('#VALUE!');
  }

  private toStringValue(value: EvalResult): string | Error {
    const scalar = this.scalar(value);
    if (scalar instanceof Error) return scalar;
    return String(scalar);
  }

  private rangeValues(node: Node): Array<CellValue | Error> {
    if (node.kind !== 'range') {
      const value = this.evalNode(node);
      return Array.isArray(value) ? value : [value];
    }
    const start = parseCellKey(node.start);
    const end = parseCellKey(node.end);
    if (!start || !end) return [new Error('#REF!')];
    const values: Array<CellValue | Error> = [];
    for (let r = Math.min(start.row, end.row); r <= Math.max(start.row, end.row); r++) {
      for (let c = Math.min(start.col, end.col); c <= Math.max(start.col, end.col); c++) {
        values.push(this.evaluate(cellKey(r, c)));
      }
    }
    return values;
  }

  private evalNode(node: Node): EvalResult {
    switch (node.kind) {
      case 'number':
        return node.value;
      case 'string':
        return node.value;
      case 'ref':
        return this.evaluate(node.key);
      case 'range':
        return this.rangeValues(node);
      case 'unary': {
        const value = this.toNumber(this.evalNode(node.value));
        if (value instanceof Error) return value;
        return node.op === '-' ? -value : value;
      }
      case 'binary': {
        const leftRaw = this.scalar(this.evalNode(node.left));
        const rightRaw = this.scalar(this.evalNode(node.right));
        if (leftRaw instanceof Error) return leftRaw;
        if (rightRaw instanceof Error) return rightRaw;
        if (node.op === '&') return `${leftRaw}${rightRaw}`;
        if (['=', '<>', '<', '>', '<=', '>='].includes(node.op)) {
          let a: number | string = leftRaw;
          let b: number | string = rightRaw;
          if (typeof a === 'string' && typeof b === 'string') {
            /* compare strings */
          } else {
            a = Number(a) || 0;
            b = Number(b) || 0;
          }
          switch (node.op) {
            case '=':
              return a === b ? 1 : 0;
            case '<>':
              return a !== b ? 1 : 0;
            case '<':
              return a < b ? 1 : 0;
            case '>':
              return a > b ? 1 : 0;
            case '<=':
              return a <= b ? 1 : 0;
            case '>=':
              return a >= b ? 1 : 0;
          }
        }
        const left = this.toNumber(leftRaw);
        const right = this.toNumber(rightRaw);
        if (left instanceof Error) return left;
        if (right instanceof Error) return right;
        switch (node.op) {
          case '+':
            return left + right;
          case '-':
            return left - right;
          case '*':
            return left * right;
          case '/':
            return right === 0 ? new Error('#DIV/0!') : left / right;
          case '^':
            return left ** right;
          default:
            return new Error('#ERROR!');
        }
      }
      case 'call': {
        const name = node.name;
        if (name === 'IF') {
          if (node.args.length < 2) return new Error('#VALUE!');
          const condition = this.toNumber(this.evalNode(node.args[0]));
          if (condition instanceof Error) return condition;
          if (condition !== 0) return this.scalar(this.evalNode(node.args[1]));
          return node.args[2] ? this.scalar(this.evalNode(node.args[2])) : 0;
        }
        const values = node.args.flatMap((arg) => this.rangeValues(arg));
        const firstError = values.find((value): value is Error => value instanceof Error);
        if (name !== 'COUNT' && firstError) return firstError;
        const numbers = values
          .filter((value): value is number | string => !(value instanceof Error) && value !== '')
          .map((value) => (typeof value === 'number' ? value : Number(value)))
          .filter((value) => Number.isFinite(value));
        switch (name) {
          case 'SUM':
          case 'SOMA':
            return numbers.reduce((sum, value) => sum + value, 0);
          case 'AVERAGE':
          case 'AVG':
          case 'MEDIA':
          case 'MÉDIA':
            return numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : new Error('#DIV/0!');
          case 'MIN':
          case 'MÍNIMO':
            return numbers.length ? Math.min(...numbers) : 0;
          case 'MAX':
          case 'MÁXIMO':
            return numbers.length ? Math.max(...numbers) : 0;
          case 'COUNT':
          case 'CONT.NÚM':
          case 'CONTAR':
            return values.filter((value) => typeof value === 'number' || (typeof value === 'string' && value !== '' && Number.isFinite(Number(value)))).length;
          case 'ROUND':
          case 'ARRED':
          case 'ARREDONDAR': {
            const [value = 0, digits = 0] = numbers;
            const factor = 10 ** digits;
            return Math.round(value * factor) / factor;
          }
          case 'ABS':
            return Math.abs(numbers[0] ?? 0);
          case 'LEN':
          case 'NÚM.CARACT':
          case 'TAMANHO': {
            const text = this.toStringValue(this.evalNode(node.args[0] ?? { kind: 'string', value: '' }));
            return text instanceof Error ? text : text.length;
          }
          case 'CONCAT':
          case 'CONCATENATE':
          case 'CONCATENAR':
            return values.map((value) => (value instanceof Error ? '' : String(value))).join('');
          case 'UPPER':
          case 'MAIÚSCULA': {
            const text = this.toStringValue(this.evalNode(node.args[0] ?? { kind: 'string', value: '' }));
            return text instanceof Error ? text : text.toUpperCase();
          }
          case 'LOWER':
          case 'MINÚSCULA': {
            const text = this.toStringValue(this.evalNode(node.args[0] ?? { kind: 'string', value: '' }));
            return text instanceof Error ? text : text.toLowerCase();
          }
          default:
            return new Error('#NAME?');
        }
      }
    }
  }
}

export function evaluateCell(cells: Record<string, string>, key: string): CellValue | Error {
  const evaluator = new Evaluator(cells);
  const result = evaluator.evaluate(key);
  return result instanceof Error ? result : result;
}

export function computeSheet(sheet: SheetTab): Record<string, string> {
  const evaluator = new Evaluator(sheet.cells);
  const out: Record<string, string> = {};
  for (const key of Object.keys(sheet.cells)) {
    const result = evaluator.evaluate(key);
    if (result instanceof Error) out[key] = result.message;
    else if (typeof result === 'number') {
      out[key] = Number.isInteger(result) ? String(result) : String(Number(result.toFixed(10)));
    } else out[key] = result;
  }
  return out;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((value) => value !== ''));
}

export function toCsv(grid: string[][]): string {
  return grid
    .map((row) =>
      row
        .map((value) => {
          if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
          return value;
        })
        .join(','),
    )
    .join('\n');
}
