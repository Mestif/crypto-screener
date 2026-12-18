"use client";
import { ListTree, LockKeyhole, LockKeyholeOpen, Redo2, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import type { Drawing } from "./market-chart";

export function DrawingControls({ drawings, selected, onSelect, onChange, onDelete, undo, redo, canUndo, canRedo, raisedLegend }: {
  drawings: Drawing[]; selected: string | null; onSelect: (id: string) => void;
  onChange: (drawing: Drawing) => void; onDelete: (id: string) => void;
  undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean;
  raisedLegend?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const drawing = drawings.find(item => item.id === selected);
  return <div className={`absolute left-2 z-30 ${raisedLegend ? "top-8" : "top-2"}`} onMouseDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <div className="glass-panel flex w-fit rounded border border-line bg-panel p-0.5">
      <button type="button" aria-label="Отменить рисунок" title="Отменить" disabled={!canUndo} onClick={undo} className="p-1 text-slate-300 disabled:opacity-25"><Undo2 size={13} /></button>
      <button type="button" aria-label="Повторить рисунок" title="Повторить" disabled={!canRedo} onClick={redo} className="p-1 text-slate-300 disabled:opacity-25"><Redo2 size={13} /></button>
      <button type="button" aria-label="Объекты графика" title="Объекты графика" aria-expanded={open} onClick={() => setOpen(value => !value)} className="p-1 text-slate-300"><ListTree size={13} /></button>
    </div>
    {open && <div className="glass-panel mt-1 w-60 max-w-[calc(100vw-90px)] rounded-md border border-line bg-panel p-2 text-[11px] text-slate-300 shadow-lg">
      <select aria-label="Выбранный объект" className="w-full rounded border border-line bg-surface p-1" value={drawing?.id ?? ""} onChange={event => onSelect(event.target.value)}>
        <option value="">Объекты · {drawings.length}</option>
        {drawings.map((item, index) => <option key={item.id} value={item.id}>{item.tool === "line" ? "Линия" : item.tool === "ray" ? "Луч" : "Рисунок"} {index + 1} · {item.start.price}</option>)}
      </select>
      {drawing && <>
        <div className="my-2 flex justify-end gap-2">
          <button type="button" title={drawing.locked ? "Разблокировать" : "Заблокировать"} aria-label={drawing.locked ? "Разблокировать объект" : "Заблокировать объект"} onClick={() => onChange({ ...drawing, locked: !drawing.locked })}>{drawing.locked ? <LockKeyhole size={14} /> : <LockKeyholeOpen size={14} />}</button>
          <button type="button" aria-label="Удалить выбранный объект" onClick={() => onDelete(drawing.id)}><Trash2 size={14} /></button>
        </div>
        {(["start", "end"] as const).filter(point => point === "start" || drawing.tool === "line").map(point => <fieldset key={`${drawing.id}-${point}`} disabled={drawing.locked} className="mb-2 grid gap-1">
          <legend className="text-slate-500">{point === "start" ? "Начало" : "Конец"}</legend>
          <input aria-label={`Цена ${point}`} key={`${point}-price-${drawing[point].price}`} type="number" step="any" defaultValue={drawing[point].price} className="w-full rounded border border-line bg-surface px-2 py-1" onBlur={event => { const price = Number(event.target.value); if (Number.isFinite(price) && price > 0) onChange({ ...drawing, [point]: { ...drawing[point], price } }); }} />
          <input aria-label={`Время UTC ${point}`} key={`${point}-time-${drawing[point].time}`} title="UTC" type="datetime-local" step="1" defaultValue={new Date(Number(drawing[point].time) * 1000).toISOString().slice(0, 19)} className="w-full rounded border border-line bg-surface px-2 py-1" onBlur={event => { const time = Date.parse(event.target.value + "Z") / 1000; if (Number.isFinite(time)) onChange({ ...drawing, [point]: { ...drawing[point], time } }); }} />
          <span className="text-[10px] text-slate-500">UTC</span>
        </fieldset>)}
      </>}
    </div>}
  </div>;
}
