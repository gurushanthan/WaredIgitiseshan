import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import type { Warehouse } from '../api'
import { useAnchoredPopover } from './useAnchoredPopover'

export function WarehousePicker({ warehouses, value, onChange }: {
  warehouses: Warehouse[]
  value: string
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  const popoverStyle = useAnchoredPopover(open, trigger, popover)
  const currentName = value === 'all' ? 'All warehouses' : warehouses.find(item => item.id === value)?.name || 'Your warehouse'
  const choices = [{ id: 'all', name: 'All warehouses' }, ...warehouses]
    .filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()))

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!root.current?.contains(target) && !popover.current?.contains(target)) setOpen(false)
    }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return <div className="warehouse-picker" ref={root}>
    <button ref={trigger} type="button" className="warehouse-switch" aria-haspopup="dialog" aria-expanded={open}
      aria-controls="warehouse-picker-menu" aria-label={`Your warehouse: ${currentName}. Change warehouse`}
      onClick={() => { setOpen(current => !current); setSearch('') }}>
      <span className="warehouse-icon"><Icon name="warehouse" size={18}/></span>
      <span className="warehouse-switch-copy"><strong>{currentName}</strong><small>Your warehouse{warehouses.length > 1 ? ` · ${warehouses.length} locations` : ''}</small></span>
      <span className={'warehouse-switch-chevron ' + (open ? 'open' : '')} aria-hidden="true"><Icon name="chevron-down" size={16}/></span>
    </button>
    {open && createPortal(<div ref={popover} style={popoverStyle} className="warehouse-popover" id="warehouse-picker-menu" role="dialog" aria-label="Your warehouse">
      <div className="warehouse-popover-heading"><span><strong>Your warehouse</strong><small>Choose which warehouse to view</small></span><button type="button" aria-label="Close warehouse menu" onClick={() => { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()) }}><Icon name="close" size={16}/></button></div>
      <label className="warehouse-search"><Icon name="search" size={16}/><input autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="Search your warehouses" aria-label="Search your warehouses"/></label>
      <div className="warehouse-options" role="group" aria-label="Your warehouses">
        {choices.map(item => {
          const selected = value === item.id
          return <button key={item.id} type="button" aria-pressed={selected}
            className={'warehouse-option ' + (selected ? 'selected' : '')}
            onClick={() => { onChange(item.id); setOpen(false); setSearch(''); requestAnimationFrame(() => trigger.current?.focus()) }}>
            <span className="warehouse-option-icon"><Icon name={item.id === 'all' ? 'overview' : 'warehouse'} size={17}/></span>
            <span className="warehouse-option-copy"><strong>{item.name}</strong><small>{item.id === 'all' ? 'Combined view of your warehouses' : 'Your warehouse'}</small></span>
            {selected && <span className="warehouse-option-selected"><Icon name="check" size={15}/><span className="warehouse-option-selected-label">Selected</span></span>}
          </button>
        })}
        {!choices.length && <p className="warehouse-empty">No warehouses match “{search}”.</p>}
      </div>
    </div>, document.body)}
  </div>
}
