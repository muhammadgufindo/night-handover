// The night log as it will be sent, read-only. Shown as text, never as rendered Markdown/HTML.
export function NightLogPreview(props: { text: string }) {
  return (
    <pre className="max-h-[420px] overflow-auto rounded-tile border border-line bg-float p-4 font-mono text-[12.5px] leading-relaxed break-words whitespace-pre-wrap text-muted-foreground">
      {props.text}
    </pre>
  )
}
