import { FileText, Upload, X } from "lucide-react"
import { useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { sizeLabel } from "../data"

const MAX_BYTES = 1024 * 1024

// Drop zone in the Juala import style: drop or browse one text file; shows name and size once
// loaded, with a way to remove it. Reading errors are reported, never thrown.
export function FileDrop(props: {
  id: string
  label: string
  accept: string
  hint: string
  file: { name: string; size: number } | null
  invalid?: boolean
  onText: (text: string, file: { name: string; size: number }) => void
  onError: (message: string) => void
  onClear: () => void
  extra?: ReactNode
}) {
  const [dragging, setDragging] = useState(false)
  const read = async (file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_BYTES) return props.onError(`${file.name} is larger than 1 MB`)
    try {
      props.onText(await file.text(), { name: file.name, size: file.size })
    } catch {
      props.onError(`${file.name} could not be read`)
    }
  }
  return (
    <div className="grid content-start gap-2">
      <span className="text-sm font-medium">{props.label}</span>
      <label
        id={props.id}
        tabIndex={-1}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void read(e.dataTransfer.files[0])
        }}
        className={cn(
          "relative grid min-h-[132px] cursor-pointer place-items-center gap-1.5 rounded-tile border border-dashed border-line-2 bg-glass-3 px-5 py-6 text-center transition-colors outline-none hover:bg-float focus-within:border-foreground",
          dragging && "border-foreground bg-float",
          props.invalid && "border-tomato",
        )}
      >
        <span className="grid size-11 place-items-center rounded-full bg-well text-muted-foreground">
          {props.file ? <FileText className="size-5" /> : <Upload className="size-5" />}
        </span>
        <span className="max-w-full truncate text-[15px] font-semibold">{props.file?.name ?? "Drop a file or browse"}</span>
        <span className="text-xs text-faint">{props.file ? sizeLabel(props.file.size) : props.hint}</span>
        <input
          type="file"
          accept={props.accept}
          className="sr-only"
          onChange={(e) => {
            void read(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        {props.file && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute top-2 right-2"
            aria-label={`Remove ${props.file.name}`}
            onClick={(e) => {
              e.preventDefault()
              props.onClear()
            }}
          >
            <X />
          </Button>
        )}
      </label>
      {props.extra}
    </div>
  )
}
