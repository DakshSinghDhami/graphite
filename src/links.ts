/**
 * @mention dropdown logic for the note editor.
 *
 * When the user types '@' inside the content textarea we show a list of
 * existing note titles.  Selecting one inserts the full @mention text.
 */

import { getAllNotes } from './notes';

// ---------------------------------------------------------------------------
export interface MentionState {
  active: boolean;
  query: string;
  /** Cursor position at which the '@' was typed. */
  atPos: number;
}

// ---------------------------------------------------------------------------
const DROPDOWN_ID = 'mention-dropdown';

function getDropdown(): HTMLElement | null {
  return document.getElementById(DROPDOWN_ID);
}

// ---------------------------------------------------------------------------
/**
 * Process a textarea input event and optionally show/hide the mention
 * dropdown.  Returns the updated MentionState (or null if unchanged).
 */
export function handleMentionInput(
  textarea: HTMLTextAreaElement,
  state: MentionState,
): MentionState | null {
  const pos = textarea.selectionStart;
  const text = textarea.value;

  // Look backwards from the cursor for '@word' pattern
  let i = pos - 1;
  while (i >= 0 && text[i] !== '@' && text[i] !== ' ' && text[i] !== '\n') {
    i--;
  }

  if (i >= 0 && text[i] === '@') {
    const query = text.slice(i + 1, pos);
    const atPos = i;
    return { active: true, query, atPos };
  }

  if (state.active) {
    hideDropdown();
    return { active: false, query: '', atPos: -1 };
  }

  return null;
}

// ---------------------------------------------------------------------------
export function showDropdown(query: string, onSelect: (title: string) => void): void {
  const dropdown = getDropdown();
  if (!dropdown) return;

  const notes = getAllNotes();
  const q = query.toLowerCase().trim();
  const matches = q
    ? notes.filter((n) => n.title.toLowerCase().includes(q))
    : notes;

  if (matches.length === 0) {
    dropdown.classList.add('hidden');
    return;
  }

  dropdown.innerHTML = '';
  dropdown.classList.remove('hidden');

  let activeIndex = 0;

  matches.forEach((note, idx) => {
    const item = document.createElement('div');
    item.className = `mention-item${idx === 0 ? ' active' : ''}`;
    item.textContent = note.title;
    item.addEventListener('mousedown', (e) => {
      e.preventDefault();
      onSelect(note.title);
    });
    item.addEventListener('mouseenter', () => {
      dropdown.querySelectorAll('.mention-item').forEach((el) => el.classList.remove('active'));
      item.classList.add('active');
      activeIndex = idx;
    });
    dropdown.appendChild(item);
  });

  // Keyboard navigation (called from editor keydown)
  (dropdown as any).__nav = (key: string) => {
    const items = dropdown.querySelectorAll<HTMLElement>('.mention-item');
    if (key === 'ArrowDown') {
      activeIndex = (activeIndex + 1) % items.length;
    } else if (key === 'ArrowUp') {
      activeIndex = (activeIndex - 1 + items.length) % items.length;
    }
    items.forEach((el, i) => el.classList.toggle('active', i === activeIndex));
    return items[activeIndex]?.textContent ?? null;
  };

  (dropdown as any).__selectActive = (): string | null => {
    const items = dropdown.querySelectorAll<HTMLElement>('.mention-item');
    return items[activeIndex]?.textContent ?? null;
  };
}

export function hideDropdown(): void {
  const dropdown = getDropdown();
  if (dropdown) dropdown.classList.add('hidden');
}

/**
 * Insert the selected mention title into the textarea at the stored cursor
 * position.
 */
export function insertMention(
  textarea: HTMLTextAreaElement,
  atPos: number,
  title: string,
): void {
  const before = textarea.value.slice(0, atPos);
  const after = textarea.value.slice(textarea.selectionStart);
  textarea.value = `${before}@${title} ${after}`;

  const newPos = atPos + title.length + 2;
  textarea.selectionStart = newPos;
  textarea.selectionEnd = newPos;
  textarea.focus();

  hideDropdown();
}
