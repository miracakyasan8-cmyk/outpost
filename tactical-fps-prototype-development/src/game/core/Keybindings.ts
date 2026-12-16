export const ACTIONS = [
  { id: 'forward', label: 'İleri', group: 'Hareket', code: 'KeyW' },
  { id: 'back', label: 'Geri', group: 'Hareket', code: 'KeyS' },
  { id: 'left', label: 'Sola hareket', group: 'Hareket', code: 'KeyA' },
  { id: 'right', label: 'Sağa hareket', group: 'Hareket', code: 'KeyD' },
  { id: 'jump', label: 'Zıpla', group: 'Hareket', code: 'Space' },
  { id: 'crouch', label: 'Eğil', group: 'Hareket', code: 'ControlLeft' },
  { id: 'walk', label: 'Sessiz yürü', group: 'Hareket', code: 'ShiftLeft' },
  { id: 'fire', label: 'Ateş et', group: 'Çatışma', code: 'Mouse0' },
  { id: 'scope', label: 'Dürbün / yakınlaştır', group: 'Çatışma', code: 'Mouse2' },
  { id: 'reload', label: 'Şarjör değiştir', group: 'Çatışma', code: 'KeyR' },
  { id: 'primary', label: 'Birinci silah', group: 'Ekipman', code: 'Digit1' },
  { id: 'secondary', label: 'İkinci silah', group: 'Ekipman', code: 'Digit2' },
  { id: 'melee', label: 'Bıçak · üçüncü slot', group: 'Ekipman', code: 'Digit3' },
  { id: 'buy', label: 'Satın alma menüsü', group: 'Ekipman', code: 'KeyB' },
  { id: 'use', label: 'C4 kur / imha et', group: 'Ekipman', code: 'KeyE' },
  { id: 'inspect', label: 'Silahı incele', group: 'Ekipman', code: 'KeyF' },
] as const;

export type GameAction = typeof ACTIONS[number]['id'];
export type Keybindings = Record<GameAction, string>;
export const DEFAULT_BINDINGS: Keybindings = Object.fromEntries(ACTIONS.map(a => [a.id, a.code])) as Keybindings;


const SPECIAL: Record<string, string> = {
  Space: 'Boşluk', ControlLeft: 'Ctrl', ShiftLeft: 'Shift', AltLeft: 'Alt',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Mouse0: 'Sol tık', Mouse1: 'Orta tık', Mouse2: 'Sağ tık', Mouse3: 'Fare 4', Mouse4: 'Fare 5',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
  Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
  CapsLock: 'Caps Lock', Enter: 'Enter', Backspace: 'Backspace', Delete: 'Sil',
  Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'Pg Up', PageDown: 'Pg Down',
};

export function normalizeBinding(code: string): string {
  return code.replace(/^(Control|Shift|Alt|Meta)Right$/, '$1Left');
}

export function bindingLabel(code: string): string {
  if (SPECIAL[code]) return SPECIAL[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return 'Num ' + code.slice(6);
  return code;
}

export function isAllowedBinding(code: string): boolean {
  return /^(Key[A-Z]|Digit\d|Numpad\d|Mouse[0-4]|F([1-9]|10)|Arrow(Up|Down|Left|Right)|Space|ControlLeft|ShiftLeft|AltLeft|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|CapsLock|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown)$/.test(code);
}

export function sanitizeBindings(value: unknown): Keybindings {
  const result = { ...DEFAULT_BINDINGS };
  if (!value || typeof value !== 'object') return result;
  const input = value as Record<string, unknown>;
  const used = new Set<string>();
  const assigned = new Set<GameAction>();
  for (const { id } of ACTIONS) {
    const code = input[id];
    if (typeof code === 'string' && isAllowedBinding(code) && !used.has(code)) {
      result[id] = code;
      used.add(code);
      assigned.add(id);
    }
  }
  // Only invalid, duplicate or missing entries are repaired; valid custom keys stay intact.
  const fallbacks = [...Object.values(DEFAULT_BINDINGS), ...Array.from({ length: 26 }, (_, i) => `Key${String.fromCharCode(65 + i)}`), 'Mouse3', 'Mouse4'];
  for (const action of ACTIONS) {
    if (assigned.has(action.id)) continue;
    const code = !used.has(action.code) ? action.code : fallbacks.find(candidate => !used.has(candidate));
    if (code) {
      result[action.id] = code;
      used.add(code);
    }
  }
  return result;
}
