'use client';

// components/manage/ReorderDrag.tsx — 🔴 THE ONE DRAG-TO-REORDER MECHANISM OF MANAGE › MENU (deals-order-1, 13 November 2026).
// It was written inline on the category list (Menu › Items) and is MOVED here, byte for byte, so the formules list (Menu › Deals)
// uses the very same thing — the same six-dot handle, the same native HTML5 drag (mouse; and a long press on touch where the
// browser supports dragging, e.g. Safari on iPad/iPhone, Chrome on Android), the same dashed-orange lifted row and orange drop
// line, the same "drop on a row → that row's place" rule. Only WHAT IS SAVED differs, and the caller passes that in.
//   • `reorderRowProps(list, index, onReorder)` — spread onto each row's outer element. On a drop it builds the new order and
//     calls `onReorder(newList)`; the caller writes each row's sort_order (1, 2, 3, …), reloads and says so.
//   • `<DragHandle title=… />` — the "⋮⋮" grip, exactly the category list's markup.
//
// menu-order-1 (16 December 2026): the dishes INSIDE an open category use it too, and their rows sit inside the category's own
// draggable row. So each list now answers only for ITS OWN rows: a row reacts to a drag (the orange line, the drop) only when the
// dragged row is in its list, and then stops the event there; any other drag passes up untouched to the list around it. Hence a
// dish drags within its own group only (another group's rows and the categories ignore it — no line, nothing on drop), and a
// category dragged over an open category's dishes still lands on that category. For the category and deal lists (nothing around
// them) nothing changes. `draggingId` is the row being dragged right now — read in dragover, where the browser hides the data.
import type { DragEvent } from 'react'

let draggingId: string | null = null

/** menu-order-1: true while a row of any reorder list is being dragged — the photo slot on a dish row (ImageDropSlot) lets such
 *  a drag through to the row instead of taking it as a file drop. */
export function isReorderDragging(): boolean { return draggingId != null }

export function reorderRowProps<T extends { id: string }>(list: readonly T[], index: number, onReorder: (next: T[]) => void | Promise<void>) {
  const row = list[index]
  const ours = () => draggingId != null && list.some(r => r.id === draggingId)
  return {
    draggable: true,
    onDragStart: (e: DragEvent<HTMLDivElement>) => {
      e.stopPropagation()   // menu-order-1: a dish's drag is the dish's, not its category's
      draggingId = row.id
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/html', row.id)
      const target = e.currentTarget as HTMLElement
      target.style.opacity = '0.5'
      target.style.border = '2px dashed #fb923c'
    },
    onDragEnd: (e: DragEvent<HTMLDivElement>) => {
      e.stopPropagation()
      draggingId = null
      const target = e.currentTarget as HTMLElement
      target.style.opacity = '1'
      target.style.border = ''
    },
    onDragOver: (e: DragEvent<HTMLDivElement>) => {
      if (!ours()) return   // not one of this list's rows: let the list around it (if any) answer
      e.stopPropagation()
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      const target = e.currentTarget as HTMLElement
      target.style.borderTop = '3px solid #fb923c'
    },
    onDragLeave: (e: DragEvent<HTMLDivElement>) => {
      if (!ours()) return
      e.stopPropagation()
      const target = e.currentTarget as HTMLElement
      target.style.borderTop = ''
    },
    onDrop: async (e: DragEvent<HTMLDivElement>) => {
      if (!ours()) return   // another list's row (another group, another category): nothing here
      e.stopPropagation()
      e.preventDefault()
      draggingId = null   // done — even if the reload below replaces the dragged row before its dragend
      const target = e.currentTarget as HTMLElement
      target.style.borderTop = ''

      const draggedId = e.dataTransfer.getData('text/html')
      if (draggedId === row.id) return

      const draggedIndex = list.findIndex(c => c.id === draggedId)
      if (draggedIndex < 0) return   // a drag from somewhere else (another list, a file): not ours
      const targetIndex = index

      // Reorder the array
      const next = [...list]
      const [removed] = next.splice(draggedIndex, 1)
      next.splice(targetIndex, 0, removed)
      await onReorder(next)
    },
  }
}

/** The "⋮⋮" grip — the category list's markup, unchanged. `draggable={false}`: the ROW is what is dragged. */
export function DragHandle({ title }: { title: string }) {
  return (
    <div className="text-slate-600 hover:text-slate-900 cursor-grab active:cursor-grabbing text-xl font-bold select-none" title={title} draggable={false}>
      ⋮⋮
    </div>
  )
}
