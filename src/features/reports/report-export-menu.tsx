import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "../../components/button";
import type { ExportFormat } from "./report-export";

interface ExportMenuProps {
  disabled: boolean;
  generating?: string;
  onExport: (format: ExportFormat) => void;
}

export function ReportExportMenu({ disabled, generating, onExport }: ExportMenuProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [openedBy, setOpenedBy] = useState<"hover" | "press" | null>(null);
  const blocked = disabled || !!generating;
  const open = !blocked && !!openedBy;

  useEffect(() => {
    if (blocked) setOpenedBy(null);
    if (!open) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpenedBy(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (menu.current?.contains(document.activeElement)) trigger.current?.focus();
      setOpenedBy(null);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, blocked]);

  function focusOption(last: boolean) {
    setOpenedBy("press");
    requestAnimationFrame(() => {
      const buttons = menu.current?.querySelectorAll("button");
      if (buttons?.length) buttons[last ? buttons.length - 1 : 0].focus();
    });
  }

  function select(format: ExportFormat) {
    setOpenedBy(null);
    trigger.current?.focus();
    onExport(format);
  }

  return <div ref={root} className="rp-export"
    onPointerEnter={(event) => {
      if (!blocked && event.pointerType === "mouse" && !open) setOpenedBy("hover");
    }}
    onPointerLeave={(event) => {
      if (event.pointerType === "mouse" && !menu.current?.contains(document.activeElement)) setOpenedBy(null);
    }}>
    <Button ref={trigger} variant="outline" disabled={blocked} aria-haspopup="menu" aria-controls={id} aria-expanded={open}
      onClick={(event) => {
        if (!event.detail) focusOption(false);
        else setOpenedBy(openedBy === "press" ? null : "press");
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        focusOption(event.key === "ArrowUp");
      }}>
      <Download size={15} aria-hidden />{generating ? `Gerando ${generating}…` : "Exportar"}
      {!generating && <ChevronDown size={13} aria-hidden />}
    </Button>
    <div ref={menu} id={id} role="menu" aria-label="Formato de exportação" hidden={!open}
      onKeyDown={(event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
        const index = buttons.findIndex((button) => button === event.target);
        buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length].focus();
      }}>
      <button type="button" role="menuitem" onClick={() => select("pdf")}><FileText size={17} aria-hidden />Baixar PDF</button>
      <button type="button" role="menuitem" onClick={() => select("xlsx")}><FileSpreadsheet size={17} aria-hidden />Baixar Excel</button>
    </div>
  </div>;
}
