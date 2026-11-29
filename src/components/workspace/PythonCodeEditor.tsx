'use client';

import { useEffect, useRef } from 'react';
import { python } from '@codemirror/lang-python';
import {
  HighlightStyle,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import {
  Compartment,
  EditorState,
  Prec,
  StateEffect,
  StateField,
  type ChangeSpec,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { basicSetup } from 'codemirror';

export interface PythonCodeEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onBlur?: () => void;
  onRunCode?: () => void;
  errorLine?: number | null;
  disabled?: boolean;
}

const INDENT_SPACES = '    ';

const setErrorLineEffect = StateEffect.define<number | null>();

const errorLineDecoration = Decoration.line({
  attributes: { class: 'cm-nalar-error-line' },
});

const errorLineField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    let next = decorations.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setErrorLineEffect)) {
        const lineNumber = effect.value;
        if (
          typeof lineNumber === 'number' &&
          lineNumber >= 1 &&
          lineNumber <= tr.state.doc.lines
        ) {
          const line = tr.state.doc.line(lineNumber);
          next = Decoration.set([errorLineDecoration.range(line.from)]);
        } else {
          next = Decoration.none;
        }
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const nalarDarkTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#1E293B',
      color: '#F1F5F9',
      fontFamily:
        "var(--font-jetbrains-mono), 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      fontSize: '13.5px',
      lineHeight: '1.65',
      minHeight: '280px',
    },
    '&.cm-focused': {
      outline: 'none',
    },
    '.cm-scroller': {
      overflow: 'auto',
      minHeight: '280px',
      maxHeight: '460px',
      fontFamily:
        "var(--font-jetbrains-mono), 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    },
    '.cm-content': {
      caretColor: '#5EEAD4',
      padding: '12px 0',
    },
    '.cm-line': {
      padding: '0 14px',
    },
    '.cm-gutters': {
      backgroundColor: '#162032',
      color: '#64748B',
      borderRight: '1px solid #334155',
      minWidth: '44px',
      userSelect: 'none',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 10px 0 8px',
      fontSize: '12px',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(148, 163, 184, 0.08)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#1E293B',
      color: '#CBD5E1',
      fontWeight: '600',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#5EEAD4',
      borderLeftWidth: '2px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      {
        backgroundColor: 'rgba(20, 184, 166, 0.28)',
      },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(56, 189, 248, 0.22)',
      outline: '1px solid rgba(56, 189, 248, 0.45)',
    },
    '.cm-nalar-error-line': {
      backgroundColor: 'rgba(239, 68, 68, 0.22)',
      boxShadow: 'inset 3px 0 0 #EF4444',
    },
    '.cm-tooltip': {
      backgroundColor: '#0F172A',
      border: '1px solid #334155',
      color: '#F1F5F9',
    },
    '.cm-tooltip-autocomplete ul li[aria-selected]': {
      backgroundColor: '#0F766E',
      color: '#FFFFFF',
    },
  },
  { dark: true }
);

const nalarDarkHighlightStyle = HighlightStyle.define([
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.definitionKeyword,
      tags.moduleKeyword,
      tags.operatorKeyword,
    ],
    color: '#38BDF8',
    fontWeight: '600',
  },
  {
    tag: [tags.function(tags.variableName), tags.definition(tags.variableName)],
    color: '#5EEAD4',
  },
  {
    tag: [tags.string, tags.special(tags.string)],
    color: '#86EFAC',
  },
  {
    tag: [tags.number, tags.bool, tags.null, tags.atom],
    color: '#FCD34D',
  },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    color: '#94A3B8',
    fontStyle: 'italic',
  },
  {
    tag: [tags.className, tags.typeName, tags.self],
    color: '#C4B5FD',
  },
  {
    tag: [tags.operator, tags.punctuation, tags.bracket],
    color: '#CBD5E1',
  },
  {
    tag: [tags.variableName, tags.propertyName],
    color: '#F1F5F9',
  },
]);

function handleTabIndent(view: EditorView): boolean {
  const { state } = view;
  const { main } = state.selection;

  if (main.empty) {
    view.dispatch(
      state.update({
        changes: { from: main.from, to: main.to, insert: INDENT_SPACES },
        selection: { anchor: main.from + INDENT_SPACES.length },
      })
    );
    return true;
  }

  const startLine = state.doc.lineAt(main.from).number;
  const endLine = state.doc.lineAt(main.to).number;
  const changes: ChangeSpec[] = [];

  for (let lineNo = startLine; lineNo <= endLine; lineNo += 1) {
    const line = state.doc.line(lineNo);
    changes.push({ from: line.from, insert: INDENT_SPACES });
  }

  view.dispatch(state.update({ changes }));
  return true;
}

function handleShiftTabDedent(view: EditorView): boolean {
  const { state } = view;
  const { main } = state.selection;
  const startLine = state.doc.lineAt(main.from).number;
  const endLine = state.doc.lineAt(main.to).number;
  const changes: ChangeSpec[] = [];

  for (let lineNo = startLine; lineNo <= endLine; lineNo += 1) {
    const line = state.doc.line(lineNo);
    const text = line.text;
    let removeCount = 0;

    if (text.startsWith('\t')) {
      removeCount = 1;
    } else {
      while (removeCount < 4 && text[removeCount] === ' ') {
        removeCount += 1;
      }
    }

    if (removeCount > 0) {
      changes.push({ from: line.from, to: line.from + removeCount });
    }
  }

  if (changes.length > 0) {
    view.dispatch(state.update({ changes }));
  }
  return true;
}

export function PythonCodeEditor({
  value,
  onChange,
  onBlur,
  onRunCode,
  errorLine = null,
  disabled = false,
}: PythonCodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const editableCompartmentRef = useRef<Compartment | null>(null);
  const isExternalSyncRef = useRef<boolean>(false);

  const initialValueRef = useRef<string>(value);
  const initialErrorLineRef = useRef<number | null>(errorLine);
  const initialDisabledRef = useRef<boolean>(disabled);

  const onChangeRef = useRef(onChange);
  const onBlurRef = useRef(onBlur);
  const onRunCodeRef = useRef(onRunCode);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onBlurRef.current = onBlur;
  }, [onBlur]);

  useEffect(() => {
    onRunCodeRef.current = onRunCode;
  }, [onRunCode]);

  // Inisialisasi EditorView CodeMirror 6 tepat 1x saat mount dan bersihkan saat unmount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }

    const editableCompartment = new Compartment();
    editableCompartmentRef.current = editableCompartment;

    const customKeymap = Prec.highest(
      keymap.of([
        {
          key: 'Mod-Enter',
          run: () => {
            onRunCodeRef.current?.();
            return true;
          },
        },
        {
          key: 'Tab',
          run: handleTabIndent,
        },
        {
          key: 'Shift-Tab',
          run: handleShiftTabDedent,
        },
      ])
    );

    const state = EditorState.create({
      doc: initialValueRef.current,
      extensions: [
        basicSetup,
        python(),
        EditorState.tabSize.of(4),
        indentUnit.of(INDENT_SPACES),
        nalarDarkTheme,
        syntaxHighlighting(nalarDarkHighlightStyle),
        errorLineField,
        customKeymap,
        editableCompartment.of(
          EditorView.editable.of(!initialDisabledRef.current)
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isExternalSyncRef.current) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
        EditorView.domEventHandlers({
          blur: () => {
            onBlurRef.current?.();
            return false;
          },
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: container,
    });
    viewRef.current = view;

    if (initialErrorLineRef.current !== null) {
      view.dispatch({
        effects: setErrorLineEffect.of(initialErrorLineRef.current),
      });
    }

    return () => {
      view.destroy();
      viewRef.current = null;
      editableCompartmentRef.current = null;
    };
  }, []);

  // Sinkronkan perubahan nilai dari luar (misal pemulihan localStorage atau Reset Kode Awal)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }

    const currentDoc = view.state.doc.toString();
    if (value !== currentDoc) {
      isExternalSyncRef.current = true;
      try {
        view.dispatch({
          changes: {
            from: 0,
            to: currentDoc.length,
            insert: value,
          },
        });
      } finally {
        isExternalSyncRef.current = false;
      }
    }
  }, [value]);

  // Sinkronkan sorotan baris error Python
  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: setErrorLineEffect.of(errorLine ?? null),
    });
  }, [errorLine]);

  // Sinkronkan status editable/disabled
  useEffect(() => {
    const view = viewRef.current;
    const compartment = editableCompartmentRef.current;
    if (!view || !compartment) {
      return;
    }
    view.dispatch({
      effects: compartment.reconfigure(EditorView.editable.of(!disabled)),
    });
  }, [disabled]);

  return (
    <div
      className={`relative bg-[#1E293B] transition-opacity ${
        disabled ? 'opacity-80' : ''
      }`}
      aria-label="Editor kode Python"
    >
      <div ref={containerRef} />
    </div>
  );
}
