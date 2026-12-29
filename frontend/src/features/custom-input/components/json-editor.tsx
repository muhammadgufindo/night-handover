import { json, jsonParseLinter } from "@codemirror/lang-json"
import { lintGutter, linter, type Diagnostic } from "@codemirror/lint"
import { EditorView } from "@codemirror/view"
import CodeMirror from "@uiw/react-codemirror"

import { cn } from "@/lib/utils"

const theme = EditorView.theme({
  "&": { backgroundColor: "transparent", fontSize: "12.5px" },
  ".cm-gutters": { backgroundColor: "transparent", border: "none", color: "var(--faint)" },
  ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--well)" },
  ".cm-content": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" },
})
// No error marker on an empty editor: empty is "nothing yet", not "invalid".
const parseLinter = jsonParseLinter()
const lintNonEmpty = (view: EditorView): Diagnostic[] => (view.state.doc.length === 0 ? [] : parseLinter(view))
const extensions = [json(), linter(lintNonEmpty), lintGutter(), EditorView.lineWrapping, theme]

// JSON field with syntax errors marked on their line (lint gutter).
export function JsonEditor(props: { id: string; value: string; onChange: (value: string) => void; invalid?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-tile border bg-float", props.invalid ? "border-tomato ring-3 ring-tomato/20" : "border-input")}>
      <CodeMirror
        id={props.id}
        value={props.value}
        onChange={props.onChange}
        extensions={extensions}
        height="420px"
        basicSetup={{ foldGutter: false, highlightActiveLine: true }}
        aria-invalid={props.invalid || undefined}
        placeholder='[ { "id": "evt_0001", "timestamp": "2026-05-25T23:14:00+08:00", ... } ]'
      />
    </div>
  )
}
