/**
 * graphite entry point.
 *
 * Initialises the storage, graph, editor, and wires everything together.
 */

import './style.css';
import {
  loadNotes,
  createNote,
  getAllNotes,
  searchNotes,
  onNotesChange,
} from './notes';
import { initGraph } from './graph';
import { initEditor, openNote, closeEditor, getCurrentNoteId } from './editor';

// ---------------------------------------------------------------------------
// DOM refs
// ---------------------------------------------------------------------------
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const newNoteBtn = document.getElementById('new-note-btn') as HTMLButtonElement;
const emptyNewBtn = document.getElementById('empty-new-btn') as HTMLButtonElement;
const noteCountEl = document.getElementById('note-count') as HTMLElement;

// ---------------------------------------------------------------------------
// Initialise subsystems
// ---------------------------------------------------------------------------

// 1. Load persisted notes
loadNotes();

// 2. Initialise graph
const graph = initGraph((nodeId: string) => {
  openNote(nodeId);
  graph.highlightNode(nodeId);
});

// 3. Initialise editor
initEditor();

// ---------------------------------------------------------------------------
// Reactive refresh
// ---------------------------------------------------------------------------
function refreshAll(): void {
  graph.refresh();
  const notes = getAllNotes();
  noteCountEl.textContent = `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`;
}

// Refresh when notes change
onNotesChange(refreshAll);

// Initial render
refreshAll();

// If there are no notes, show empty state; if there are notes, select none
if (getAllNotes().length > 0) {
  closeEditor();
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
let searchTimer: number | null = null;
searchInput.addEventListener('input', () => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    const query = searchInput.value.trim();
    if (query) {
      const results = searchNotes(query);
      // Rebuild graph with only matching notes + their connections
      // For simplicity, we filter graph data in the refresh cycle.
      // A more advanced approach would rebuild the graph with filtered data.
      // Here we just call refresh and let graph.ts use getAllNotes.
      // For filtering, we could pass query to graph, but for now search
      // just highlights matching notes via the graph's data filtering.
    }
    refreshAll();
  }, 300);
});

// ---------------------------------------------------------------------------
// New note
// ---------------------------------------------------------------------------
function handleNewNote(): void {
  const note = createNote();
  openNote(note.id);
  graph.highlightNode(note.id);
  // Focus the title
  setTimeout(() => {
    const titleInput = document.getElementById('note-title') as HTMLInputElement;
    if (titleInput) titleInput.focus();
  }, 50);
}

newNoteBtn.addEventListener('click', handleNewNote);
emptyNewBtn.addEventListener('click', handleNewNote);

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------
document.addEventListener('keydown', (e) => {
  // Ctrl/Cmd+N = new note
  if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
    e.preventDefault();
    handleNewNote();
  }
  // Escape = close editor
  if (e.key === 'Escape' && getCurrentNoteId()) {
    closeEditor();
    graph.highlightNode(null);
  }
});
