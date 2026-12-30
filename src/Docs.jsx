import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import { TableKit } from '@tiptap/extension-table';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import ImageExt from '@tiptap/extension-image';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Typography from '@tiptap/extension-typography';
import { Placeholder, CharacterCount } from '@tiptap/extensions';
import { Markdown } from '@tiptap/markdown';
import {
  ChevronRight, CornerUpLeft, Folder, FolderInput, FolderPlus,
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, Check, Code, CodeSquare, Download, Eraser, ExternalLink, FilePlus2, FileText, Highlighter, ImagePlus,
  IndentDecrease, IndentIncrease, Italic, Link2, List, ListChecks, ListOrdered, ListTree, Minus, Moon, PanelLeft, Pencil, Quote, Redo2, Replace, Search, Strikethrough, Subscript as Sub, Sun, Superscript as Sup, Table2, Trash2, Underline, Undo2, X,
} from 'lucide-react';
import { FontPick } from './Fonts.jsx';
import { bluetoothRow } from './Send.jsx';
import { ago, call, docTitle, nx, useLoad, useNexus } from './lib.jsx';
import { Ask, Btn, Empty, MenuAt, Modal, useDrop } from './ui.jsx';

const SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 30, 36, 48, 64, 80];
const COLORS = ['#e5484d', '#f2762e', '#d9a514', '#2f9e5b', '#1e9bb8', '#3b7ddd', '#7a5af0', '#d6409f', '#8b6b4e', '#6b7280', '#111318', '#ffffff'];
const MARKS = ['#fff0a3', '#ffd2a8', '#ffc4cf', '#e2ccff', '#c3dcff', '#bdeee6', '#c9efbe', '#dfe2e8'];

// Find: marks every match and keeps track of the current one.
const findKey = new PluginKey('find');
const Find = Extension.create({
  name: 'find',
  addProseMirrorPlugins() {
    const scan = (doc, q) => {
      const out = [];
      if (q) doc.descendants((n, pos) => { if (!n.isTextblock) return; let text = ''; n.forEach((c) => { text += c.isText ? c.text : '\ufffc'.repeat(c.nodeSize); }); const low = text.toLowerCase(), s = q.toLowerCase(); if (low.length !== text.length) return; for (let i = low.indexOf(s); i >= 0; i = low.indexOf(s, i + s.length)) out.push([pos + 1 + i, pos + 1 + i + s.length]); return false; });
      return out;
    };
    return [new Plugin({
      key: findKey,
      state: {
        init: () => ({ q: '', at: 0, hits: [] }),
        apply(tr, v) { const m = tr.getMeta(findKey); if (!m && !tr.docChanged) return v; const n = { ...v, ...m }; n.hits = scan(tr.doc, n.q); n.at = n.hits.length ? (n.at + n.hits.length) % n.hits.length : 0; return n; },
      },
      props: { decorations(s) { const v = findKey.getState(s); return DecorationSet.create(s.doc, v.hits.map(([a, b], i) => Decoration.inline(a, b, { class: i === v.at ? 'found now' : 'found' }))); } },
    })];
  },
});

function FindBar({ editor, onClose }) {
  const [q, setQ] = useState('');
  const [r, setR] = useState('');
  const st = findKey.getState(editor.state) || { hits: [], at: 0 };
  const meta = (m) => { editor.view.dispatch(editor.state.tr.setMeta(findKey, m)); requestAnimationFrame(() => editor.view.dom.querySelector('.found.now')?.scrollIntoView({ block: 'center' })); };
  useEffect(() => { meta({ q, at: 0 }); }, [q]);
  useEffect(() => () => { if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(findKey, { q: '', at: 0 })); }, []);
  const swap = (all) => {
    const { hits, at } = findKey.getState(editor.state);
    if (!hits.length) return;
    const tr = editor.state.tr;
    for (const [a, b] of (all ? [...hits].reverse() : [hits[at]])) { if (r) tr.replaceWith(a, b, editor.schema.text(r, tr.doc.resolve(a).marksAcross(tr.doc.resolve(b)) || [])); else tr.delete(a, b); }
    editor.view.dispatch(tr);
  };
  return (
    <form className="findbar" onSubmit={(e) => { e.preventDefault(); meta({ at: st.at + 1 }); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); meta({ at: st.at - 1 }); } }}>
      <Search size={15} aria-hidden /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find" aria-label="Find" /><span className="count">{q ? `${st.hits.length ? st.at + 1 : 0} of ${st.hits.length}` : ''}</span>
      <Replace size={15} aria-hidden /><input value={r} onChange={(e) => setR(e.target.value)} placeholder="Replace with" aria-label="Replace with" /><Btn onClick={() => swap(false)}>Replace</Btn><Btn onClick={() => swap(true)}>Replace all</Btn><button hidden /><Btn icon={X} kind="ghost" aria-label="Close" onClick={onClose} />
    </form>
  );
}

function Pop({ icon: I, label, children, width, bar }) {
  const [open, set] = useState(false);
  const ref = useRef();
  useEffect(() => { if (!open) return; const f = (e) => { if (!ref.current?.contains(e.target)) set(false); }; addEventListener('mousedown', f); return () => removeEventListener('mousedown', f); }, [open]);
  return <span className="pop" ref={ref} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); set(false); } }}><button type="button" className="tool" title={label} aria-label={label} aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => set(!open)}><I size={16} strokeWidth={1.9} />{bar && <i className="bar" style={{ background: bar }} />}</button>{open && <div className="pop-body" style={{ width }}>{children(() => set(false))}</div>}</span>;
}

function LinkForm({ editor, close }) {
  const [v, set] = useState(editor.getAttributes('link').href || '');
  const apply = (e) => {
    e.preventDefault();
    const url = v.trim(), chain = editor.chain().focus().extendMarkRange('link');
    if (!url) chain.unsetLink().run();
    else { const href = /^[a-z][\w+.-]*:/i.test(url) ? url : 'https://' + url; if (editor.state.selection.empty && !editor.isActive('link')) editor.chain().focus().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href } }] }).run(); else chain.setLink({ href }).run(); }
    close();
  };
  return <form className="link-form" onSubmit={apply}><input autoFocus value={v} onChange={(e) => set(e.target.value)} placeholder="Paste a web address" aria-label="Web address" /><button className="btn primary">Apply</button></form>;
}

const readImage = (file) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onerror = no;
  r.onload = () => {
    const im = new Image();
    im.onerror = () => no(new Error('That image could not be read.'));
    im.onload = () => {
      if (im.width <= 1800 && file.size < 1.5e6) return ok(r.result);
      const c = document.createElement('canvas'), k = Math.min(1, 1800 / im.width);
      c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      ok(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', .88));
    };
    im.src = r.result;
  };
  r.readAsDataURL(file);
});

const T = ({ icon: I, label, on, run, off }) => <button type="button" className="tool" title={label} aria-label={label} aria-pressed={!!on} disabled={off} onMouseDown={(e) => e.preventDefault()} onClick={run}><I size={16} strokeWidth={1.9} /></button>;

function Toolbar({ editor, plain, onFormat }) {
  const { toast } = useNexus();
  const file = useRef();
  const c = () => editor.chain().focus();
  const is = (...a) => editor.isActive(...a);
  const undo = <><T icon={Undo2} label="Undo (Ctrl+Z)" off={!editor.can().undo()} run={() => c().undo().run()} /><T icon={Redo2} label="Redo (Ctrl+Y)" off={!editor.can().redo()} run={() => c().redo().run()} /></>;
  if (plain) return <div className="toolbar">{undo}<Btn icon={Baseline} onClick={onFormat} title="Bold, headings, colors, pictures and tables. Saved as a formatted document instead of .txt.">Add formatting</Btn><span className="plain-note">Saved as a plain .txt file</span></div>;
  const style = is('heading') ? 'h' + editor.getAttributes('heading').level : is('codeBlock') ? 'code' : 'p';
  const ts = editor.getAttributes('textStyle');
  const size = parseInt(ts.fontSize) || '';
  const list = is('taskItem') ? 'taskItem' : 'listItem';
  const align = ['center', 'right', 'justify'].find((a) => is({ textAlign: a })) || 'left';
  const lh = editor.getAttributes('paragraph').lineHeight || ts.lineHeight || '';
  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <span className="grp">{undo}</span>
      <span className="grp">
        <select aria-label="Paragraph style" value={style} onChange={(e) => { const v = e.target.value; v === 'p' ? c().setParagraph().run() : v === 'code' ? c().setCodeBlock().run() : c().setHeading({ level: +v[1] }).run(); }}><option value="p">Normal text</option>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={'h' + n}>Heading {n}</option>)}<option value="code">Code block</option></select>
        <FontPick value={ts.fontFamily} onPick={(f) => (f ? c().setFontFamily(f).run() : c().unsetFontFamily().run())} />
        <select aria-label="Font size" value={size} style={{ width: 66 }} onChange={(e) => (e.target.value ? c().setFontSize(e.target.value + 'px').run() : c().unsetFontSize().run())}><option value="">Auto</option>{(size && !SIZES.includes(size) ? [size, ...SIZES] : SIZES).map((n) => <option key={n}>{n}</option>)}</select>
      </span>
      <span className="grp">
        <T icon={Bold} label="Bold (Ctrl+B)" on={is('bold')} run={() => c().toggleBold().run()} /><T icon={Italic} label="Italic (Ctrl+I)" on={is('italic')} run={() => c().toggleItalic().run()} /><T icon={Underline} label="Underline (Ctrl+U)" on={is('underline')} run={() => c().toggleUnderline().run()} /><T icon={Strikethrough} label="Strikethrough" on={is('strike')} run={() => c().toggleStrike().run()} />
        <Pop icon={Baseline} label="Text color" width={196} bar={ts.color || 'currentColor'}>{(close) => <><div className="palette">{COLORS.map((x) => <button key={x} type="button" aria-label={x} style={{ background: x }} onMouseDown={(e) => e.preventDefault()} onClick={() => { c().setColor(x).run(); close(); }} />)}</div><button type="button" className="pop-row" onClick={() => { c().unsetColor().run(); close(); }}>Automatic</button><label className="pop-row">Custom<input type="color" defaultValue="#3b7ddd" onChange={(e) => editor.chain().setColor(e.target.value).run()} /></label></>}</Pop>
        <Pop icon={Highlighter} label="Highlight" width={164} bar={editor.getAttributes('highlight').color || 'transparent'}>{(close) => <><div className="palette four">{MARKS.map((x) => <button key={x} type="button" aria-label={x} style={{ background: x }} onMouseDown={(e) => e.preventDefault()} onClick={() => { c().setHighlight({ color: x }).run(); close(); }} />)}</div><button type="button" className="pop-row" onClick={() => { c().unsetHighlight().run(); close(); }}>No highlight</button></>}</Pop>
        <T icon={Sup} label="Superscript" on={is('superscript')} run={() => c().unsetSubscript().toggleSuperscript().run()} /><T icon={Sub} label="Subscript" on={is('subscript')} run={() => c().unsetSuperscript().toggleSubscript().run()} /><T icon={Code} label="Inline code" on={is('code')} run={() => c().toggleCode().run()} />
      </span>
      <span className="grp">
        <T icon={AlignLeft} label="Align left" on={align === 'left'} run={() => c().setTextAlign('left').run()} /><T icon={AlignCenter} label="Align center" on={align === 'center'} run={() => c().setTextAlign('center').run()} /><T icon={AlignRight} label="Align right" on={align === 'right'} run={() => c().setTextAlign('right').run()} /><T icon={AlignJustify} label="Justify" on={align === 'justify'} run={() => c().setTextAlign('justify').run()} />
        <select aria-label="Line spacing" title="Line spacing" value={lh} style={{ width: 66 }} onChange={(e) => (e.target.value ? c().setLineHeight(e.target.value).run() : c().unsetLineHeight().run())}><option value="">1.6</option>{['1', '1.15', '1.5', '2', '2.5'].map((n) => <option key={n}>{n}</option>)}</select>
      </span>
      <span className="grp">
        <T icon={List} label="Bulleted list" on={is('bulletList')} run={() => c().toggleBulletList().run()} /><T icon={ListOrdered} label="Numbered list" on={is('orderedList')} run={() => c().toggleOrderedList().run()} /><T icon={ListChecks} label="Checklist" on={is('taskList')} run={() => c().toggleTaskList().run()} />
        <T icon={IndentDecrease} label="Decrease indent" off={!editor.can().liftListItem(list)} run={() => c().liftListItem(list).run()} /><T icon={IndentIncrease} label="Increase indent" off={!editor.can().sinkListItem(list)} run={() => c().sinkListItem(list).run()} />
      </span>
      <span className="grp">
        <Pop icon={Link2} label="Link (Ctrl+Shift+K)" width={300}>{(close) => <LinkForm editor={editor} close={close} />}</Pop>
        <T icon={ImagePlus} label="Insert image" run={() => file.current.click()} />
        <Pop icon={Table2} label="Table" width={190}>{(close) => { const R = (t, f, d) => <button type="button" className={'pop-row' + (d ? ' danger' : '')} onClick={() => { f(c()).run(); close(); }}>{t}</button>; return is('table') ? <>{R('Add row below', (x) => x.addRowAfter())}{R('Add row above', (x) => x.addRowBefore())}{R('Add column right', (x) => x.addColumnAfter())}{R('Add column left', (x) => x.addColumnBefore())}{R('Merge or split cells', (x) => x.mergeOrSplit())}{R('Header row on or off', (x) => x.toggleHeaderRow())}{R('Delete row', (x) => x.deleteRow())}{R('Delete column', (x) => x.deleteColumn())}{R('Delete table', (x) => x.deleteTable(), true)}</> : <>{[[2, 2], [3, 3], [4, 4], [5, 3]].map(([a, b]) => <div key={a + '' + b}>{R(`${a} columns, ${b} rows`, (x) => x.insertTable({ cols: a, rows: b, withHeaderRow: true }))}</div>)}</>; }}</Pop>
        <T icon={Quote} label="Quote" on={is('blockquote')} run={() => c().toggleBlockquote().run()} /><T icon={CodeSquare} label="Code block" on={is('codeBlock')} run={() => c().toggleCodeBlock().run()} /><T icon={Minus} label="Divider line" run={() => c().setHorizontalRule().run()} /><T icon={Eraser} label="Clear formatting" run={() => c().unsetAllMarks().clearNodes().run()} />
      </span>
      <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) try { c().setImage({ src: await readImage(f) }).run(); } catch (x) { toast(x.message, true); } }} />
    </div>
  );
}

const textToDoc = (t) => ({ type: 'doc', content: t.split('\n').map((l) => (l ? { type: 'paragraph', content: [{ type: 'text', text: l }] } : { type: 'paragraph' })) });
const FORMATS = [['docx', 'Word document (.docx)'], ['pdf', 'PDF'], ['md', 'Markdown (.md)'], ['html', 'Web page (.html)'], ['txt', 'Plain text (.txt)']];

function Editor({ rel, file, onRenamed }) {
  const { state, run, toast, flushers, go } = useNexus();
  const [title, setTitle] = useState(docTitle(rel.split('/').pop()));
  const [status, setStatus] = useState('Saved');
  const [find, setFind] = useState(false);
  const [outline, setOutline] = useState(false);
  const [, redraw] = useReducer((n) => n + 1, 0);
  const path = useRef(rel), dirty = useRef(false), timer = useRef(), chainP = useRef(Promise.resolve());
  const plain = file.type === 'text', md = file.type === 'markdown';
  const ed = useRef();

  const save = () => {
    clearTimeout(timer.current);
    if (!dirty.current || !ed.current) return chainP.current;
    dirty.current = false;
    const e = ed.current;
    const body = plain ? e.getText({ blockSeparator: '\n' }) : md ? e.getMarkdown() : e.getHTML();
    // Saves run one after another so an older one can never land on top of a newer one.
    chainP.current = chainP.current.then(() => call('writeDoc', path.current, file.type, body, file.crlf)).then(() => { if (!dirty.current) setStatus('Saved'); }, (x) => { dirty.current = true; setStatus('Not saved'); toast(x.message, true); });
    return chainP.current;
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: !plain, defaultProtocol: 'https' }, ...(plain && { heading: false, bold: false, italic: false, strike: false, code: false, codeBlock: false, blockquote: false, bulletList: false, orderedList: false, horizontalRule: false, underline: false }) }),
      ...(plain ? [] : [TextAlign.configure({ types: ['heading', 'paragraph'] }), TextStyleKit, Highlight.configure({ multicolor: true }), TableKit.configure({ table: { resizable: true } }), TaskList, TaskItem.configure({ nested: true }), ImageExt.configure({ allowBase64: true, resize: { enabled: true, minWidth: 60, minHeight: 40, alwaysPreserveAspectRatio: true } }), Subscript, Superscript, Typography]),
      Placeholder.configure({ placeholder: plain ? 'Start typing' : 'Start writing. Markdown works too: # for a heading, - for a list, > for a quote.' }), CharacterCount, Markdown, Find,
    ],
    content: plain ? textToDoc(file.body) : file.body,
    ...(md && { contentType: 'markdown' }),
    autofocus: 'start',
    editorProps: {
      attributes: { class: 'prose' + (plain ? ' plain' : ''), spellcheck: String(state.settings.spellcheck) },
      handlePaste: (v, e) => insert([...e.clipboardData.files]),
      handleDrop: (v, e, s, moved) => (moved ? false : insert([...e.dataTransfer.files])),
      handleClick: (v, pos, e) => { const a = e.target.closest('a'); if (a && e.ctrlKey) { window.open(a.href); return true; } return false; },
    },
    onTransaction: redraw,
    onUpdate: () => { dirty.current = true; setStatus('Saving…'); clearTimeout(timer.current); timer.current = setTimeout(save, 700); },
  }, [rel]);
  ed.current = editor;
  function insert(files) {
    const pics = plain ? [] : files.filter((f) => f.type.startsWith('image/'));
    if (!pics.length) return false;
    (async () => { for (const f of pics) try { ed.current.chain().focus().setImage({ src: await readImage(f) }).run(); } catch (x) { toast(x.message, true); } })();
    return true;
  }
  useEffect(() => { flushers.add(save); return () => { flushers.delete(save); save(); }; }, []);

  useEffect(() => {
    const key = (e) => { if (!e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); if (k === 'f') { e.preventDefault(); setFind(true); } if (k === 's') { e.preventDefault(); save(); } };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, []);

  const rename = () => {
    const name = title.trim(), cur = path.current.split('/').pop(), ext = cur.slice(cur.lastIndexOf('.'));
    if (!name || name === docTitle(cur)) return setTitle(docTitle(cur));
    run(async () => { await save(); path.current = await call('rename', path.current, name + ext); setTitle(docTitle(path.current.split('/').pop())); onRenamed(path.current); });
  };
  const exportAs = (f) => run(async () => { const body = f === 'md' ? editor.getMarkdown() : f === 'txt' ? editor.getText({ blockSeparator: '\n' }) : editor.getHTML(); const p = await call('exportDoc', title, f, body); if (p) toast('Exported to ' + p); });
  const format = () => run(async () => { await save(); const to = await call('formatDoc', path.current, editor.getHTML()); toast('This document can now have formatting.'); go({ page: 'docs', doc: to }); });
  const asText = () => run(async () => { const to = await call('newDoc', docTitle(path.current.split('/').pop()), editor.getText({ blockSeparator: '\n' }), 'txt'); toast('Saved as a .txt document. The original is still here.'); go({ page: 'docs', doc: to }); });
  const heads = [];
  if (outline && editor) editor.state.doc.descendants((n, pos) => { if (n.type.name === 'heading') heads.push({ level: n.attrs.level, text: n.textContent, pos }); });
  const words = editor?.storage.characterCount.words() || 0;
  return (
    <div className={'editor paper-' + state.settings.paper + (state.settings.pageFill ? ' fill' : '')}>
      <header><Btn icon={PanelLeft} kind="ghost" aria-pressed={!state.settings.docList} title={state.settings.docList ? 'Hide the list of documents' : 'Show the list of documents'} aria-label={state.settings.docList ? 'Hide the list of documents' : 'Show the list of documents'} onClick={() => run(() => call('settings', { docList: !state.settings.docList }))} /><input className="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') { e.currentTarget.blur(); editor.commands.focus(); } }} aria-label="Document title" spellCheck={false} />
        <span className={'saved' + (status === 'Not saved' ? ' bad' : '')} role="status">{status === 'Saved' && <Check size={14} />}{status}</span>
        <Btn icon={ListTree} kind="ghost" aria-pressed={outline} title="Outline" aria-label="Outline" onClick={() => setOutline(!outline)} /><Btn icon={Search} kind="ghost" title="Find and replace (Ctrl+F)" aria-label="Find and replace" onClick={() => setFind(!find)} />
        <Btn icon={state.settings.paper === 'dark' ? Sun : Moon} kind="ghost" title={state.settings.paper === 'dark' ? 'White page' : 'Dark page'} aria-label={state.settings.paper === 'dark' ? 'White page' : 'Dark page'} onClick={() => run(() => call('settings', { paper: state.settings.paper === 'dark' ? 'light' : 'dark' }))} />
        <Pop icon={Download} label="Export" width={210}>{(close) => <>{!plain && <button type="button" className="pop-row" onClick={() => { close(); asText(); }}>Save a .txt copy in Documents</button>}{FORMATS.map(([f, t]) => <button key={f} type="button" className="pop-row" onClick={() => { close(); exportAs(f); }}>{t}</button>)}</>}</Pop></header>
      {editor && <Toolbar editor={editor} plain={plain} onFormat={format} />}
      {find && editor && <FindBar editor={editor} onClose={() => { setFind(false); editor.commands.focus(); }} />}
      <div className="sheet-wrap">{outline && <nav className="outline" aria-label="Outline">{heads.length ? heads.map((x) => <button key={x.pos} style={{ paddingLeft: 10 + (x.level - 1) * 12 }} onClick={() => { editor.chain().focus(x.pos + 1).run(); editor.view.nodeDOM(x.pos)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }}>{x.text || 'Untitled'}</button>) : <p>Headings you add show up here.</p>}</nav>}
        <div className="sheet-scroll" onClick={(e) => e.target === e.currentTarget && editor.commands.focus('end')}><div className="sheet"><EditorContent editor={editor} /></div></div></div>
      <footer><span>{words.toLocaleString()} {words === 1 ? 'word' : 'words'}</span><span>{(editor?.storage.characterCount.characters() || 0).toLocaleString()} characters</span><span>{Math.max(1, Math.round(words / 230))} min read</span>{md && <span className="note">Markdown file: fonts, colors and alignment are not kept in this format.</span>}</footer>
    </div>
  );
}

export default function Docs({ route }) {
  const { state, go, run, toast, confirm, newDoc, send, flushers } = useNexus();
  const [docs, reloadDocs] = useLoad(() => call('docs'), []), [bare, reloadBare] = useLoad(() => call('docFolders'), []), reload = () => { reloadDocs(); reloadBare(); };
  const [opened, setOpened] = useState(() => { try { return new Set(JSON.parse(localStorage.docFolders)); } catch { return new Set(); } }), [aim, setAim] = useState(null), [moving, setMoving] = useState(null);
  const fold = (rel, on) => setOpened((s) => { const n = new Set(s); (on ?? !n.has(rel)) ? n.add(rel) : n.delete(rel); localStorage.docFolders = JSON.stringify([...n]); return n; });
  const [file, setFile] = useState(null);
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(null);
  const [ask, setAsk] = useState(null);
  const [nonce, setNonce] = useState(0);
  const renamed = useRef(null);
  useEffect(() => {
    if (!route.doc) { setFile(null); return; }
    if (renamed.current === route.doc) { renamed.current = null; return; }
    let live = true;
    call('readDoc', route.doc).then((d) => { if (!live) return; if (d.type === 'external') { run(() => call('openFile', route.doc)); go({ page: 'docs' }); } else setFile({ rel: route.doc, d }); }, (e) => { if (live) { toast(e.message, true); setFile(null); } });
    return () => { live = false; };
  }, [route.doc, nonce]);
  const list = (Array.isArray(docs) ? docs : []).filter((d) => d.name.toLowerCase().includes(q.toLowerCase()));
  // Folders are the real ones in Documents. A document anywhere else in the library is in the loose list.
  const dirOf = (rel) => rel.split('/').slice(0, -1).join('/'), last = (rel) => rel.split('/').pop(), inDocs = (rel) => rel.startsWith('Documents/');
  const folders = useMemo(() => {
    const all = new Set(), up = (d) => { for (; inDocs(d); d = dirOf(d)) all.add(d); };
    for (const d of Array.isArray(docs) ? docs : []) up(dirOf(d.rel)); for (const f of Array.isArray(bare) ? bare : []) up(f);
    return [...all].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  }, [docs, bare]);
  useEffect(() => { for (let d = dirOf(route.doc || ''); inDocs(d); d = dirOf(d)) fold(d, true); }, [route.doc]);
  /** The open document may be what is moved, so what was typed is saved first, and it stays open afterwards. */
  const relocate = (from, act) => run(async () => { await Promise.all([...flushers].map((f) => f())); const to = await act(), at = route.doc; if (at && (at === from || at.startsWith(from + '/'))) go({ page: 'docs', doc: to + at.slice(from.length) }); reload(); });
  const move = (rel, dest) => { if (dirOf(rel) === dest || rel === dest || dest.startsWith(rel + '/')) return; relocate(rel, async () => { const [to] = await call('move', [rel], dest); if (dest !== 'Documents') fold(dest, true); toast(`Moved to ${last(dest)}.`); return to; }); };
  const mk = (into = 'Documents') => setAsk({ title: 'New folder', label: 'Folder name', value: 'New folder', ok: 'Create', onDone: (v) => run(async () => { const to = await call('mkdir', into, v); fold(into, true); fold(to, true); reload(); }) });
  const onto = (dest) => ({
    onDragOver: (e) => { const t = e.dataTransfer.types; if (!t.includes('nexus/files') && !t.includes('Files')) return; e.preventDefault(); e.stopPropagation(); if (t.includes('Files')) e.dataTransfer.dropEffect = 'copy'; if (aim !== dest) setAim(dest); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAim(null); },
    onDrop: (e) => { const d = e.dataTransfer.getData('nexus/files'); setAim(null); e.preventDefault(); if (d) { e.stopPropagation(); for (const r of JSON.parse(d)) move(r, dest); return; } e.nativeEvent.taken = true; const p = [...e.dataTransfer.files].map((f) => window.nexus.pathOf(f)).filter(Boolean); if (p.length) run(async () => { const n = await call('import', p, dest); toast(`${n.length} added to ${last(dest)}.`); reload(); }); },
  });
  const lift = (rel) => ({ draggable: true, onDragStart: (e) => { e.stopPropagation(); e.dataTransfer.setData('nexus/files', JSON.stringify([rel])); e.dataTransfer.effectAllowed = 'copyMove'; } });
  const folderMenu = (e, rel) => { e.preventDefault(); e.stopPropagation(); const n = (Array.isArray(docs) ? docs : []).filter((d) => d.rel.startsWith(rel + '/')).length; setMenu({ x: e.clientX, y: e.clientY, items: [['New document here', FilePlus2, () => newDoc(rel)], ['New folder here', FolderPlus, () => mk(rel)], ['Rename', Pencil, () => setAsk({ title: 'Rename folder', label: 'Folder name', value: last(rel), onDone: (v) => relocate(rel, async () => { const to = await call('rename', rel, v); fold(to, opened.has(rel)); return to; }) })], ...(dirOf(rel) === 'Documents' ? [] : [['Take out of this folder', CornerUpLeft, () => move(rel, dirOf(dirOf(rel)))]]), ['Open in Files', FolderInput, () => go({ page: 'files', rel })], null, ['Delete', Trash2, () => confirm({ trash: true, title: `Delete “${last(rel)}”?`, text: `The folder goes to the Recycle Bin with everything in it${n ? `, including ${n} ${n === 1 ? 'document' : 'documents'}` : ''}.`, ok: 'Move to Recycle Bin', onDone: () => run(async () => { if (route.doc?.startsWith(rel + '/')) go({ page: 'docs' }); await call('trash', [rel]); reload(); }) }), true]] }); };
  const Row = (d, depth, where) => <li key={d.rel}><button {...lift(d.rel)} style={{ paddingLeft: 12 + depth * 18 }} aria-current={route.doc === d.rel} onClick={() => go({ page: 'docs', doc: d.rel })} onContextMenu={(e) => ctx(e, d)}><b>{docTitle(d.name)}</b><small>{ago(d.mtime)}{/\.html?$/i.test(d.name) ? '' : `, ${d.name.split('.').pop()}`}{where && inDocs(dirOf(d.rel)) ? `, in ${last(dirOf(d.rel))}` : ''}</small></button></li>;
  const Level = (at, depth) => [
    ...folders.filter((f) => dirOf(f) === at).map((f) => { const on = opened.has(f), n = list.filter((d) => d.rel.startsWith(f + '/')).length; return <li key={f}><button className={'folder' + (aim === f ? ' target' : '')} aria-expanded={on} style={{ paddingLeft: 12 + depth * 18 }} {...lift(f)} {...onto(f)} onClick={() => fold(f)} onContextMenu={(e) => folderMenu(e, f)}><ChevronRight size={13} /><Folder size={16} color="#ffc956" /><b>{last(f)}</b><small>{n}</small></button>{on && <ul>{Level(f, depth + 1)}{!n && !folders.some((x) => dirOf(x) === f) && <li className="none" style={{ paddingLeft: 30 + depth * 18 }}>Drag documents here</li>}</ul>}</li>; }),
    ...list.filter((d) => (dirOf(d.rel) === at) || (depth === 0 && !inDocs(d.rel))).map((d) => Row(d, depth)),
  ];
  const [over, drop] = useDrop((p) => run(async () => { const n = await call('import', p, 'Documents'); toast(`${n.length} added to Documents.`); reload(); }));
  const ctx = (e, d) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [['Open', FileText, () => go({ page: 'docs', doc: d.rel })], ['Rename', Pencil, () => setAsk({ title: 'Rename document', label: 'Name', value: docTitle(d.name), onDone: (v) => run(async () => { const to = await call('rename', d.rel, v + d.name.slice(d.name.lastIndexOf('.'))); reload(); if (route.doc === d.rel) go({ page: 'docs', doc: to }); }) })], ...(folders.length ? [['Move to a folder', FolderInput, () => setMoving(d)]] : []), ...(inDocs(dirOf(d.rel)) ? [['Take out of this folder', CornerUpLeft, () => move(d.rel, dirOf(dirOf(d.rel)))]] : []), ['Show in Explorer', ExternalLink, () => run(() => call('reveal', d.rel))], bluetoothRow([d.rel], send), null, ['Delete', Trash2, () => confirm({ trash: true, title: `Delete “${docTitle(d.name)}”?`, text: 'You can restore it from the Recycle Bin.', ok: 'Move to Recycle Bin', onDone: () => run(async () => { if (route.doc === d.rel) go({ page: 'docs' }); await call('trash', [d.rel]); reload(); }) }), true]] }); };
  return (
    <div className="docs">
      {(state.settings.docList || !file) && <aside className={'doc-list' + (over ? ' dropping' : '')} {...drop}><header><h1>Documents</h1><span className="row"><Btn icon={FolderPlus} aria-label="New folder" title="New folder" onClick={() => mk()} /><Btn icon={FilePlus2} kind="primary" onClick={() => newDoc()}>New</Btn></span></header>
        <label className="search-bar small"><Search size={16} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter documents" aria-label="Filter documents" /></label>
        <ul className={aim === 'Documents' ? 'target' : ''} {...onto('Documents')}>{q ? list.map((d) => Row(d, 0, true)) : Level('Documents', 0)}</ul></aside>}
      {file ? <Editor key={file.rel + nonce} rel={file.rel} file={file.d} onRenamed={(to) => { renamed.current = to; go({ page: 'docs', doc: to }); reload(); }} />
        : <div className="page"><Empty icon={FileText} title={docs?.length ? 'Choose a document' : 'Nothing written yet'} actions={<Btn icon={FilePlus2} kind="primary" onClick={newDoc}>New document</Btn>}>Documents save on their own as you type, and export to Word, PDF or Markdown.</Empty></div>}
      {menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}{ask && <Ask {...ask} onClose={() => setAsk(null)} />}{moving && <Modal title="Move to a folder" onClose={() => setMoving(null)} width={400}><ul className="send-list">{['Documents', ...folders].filter((f) => f !== dirOf(moving.rel)).map((f) => <li key={f} style={{ marginLeft: Math.max(0, f.split('/').length - 1) * 16 }}><Folder size={16} color="#ffc956" /><b>{last(f)}</b><Btn aria-label={`Move to ${last(f)}`} onClick={() => { setMoving(null); move(moving.rel, f); }}>Move</Btn></li>)}</ul></Modal>}
    </div>
  );
}
