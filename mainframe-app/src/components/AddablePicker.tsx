import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import { useAnchoredPopover } from './useAnchoredPopover'

export function AddablePicker({ label, value, options, placeholder, onSelect, onAdd, onEdit, onDelete }: {
  label: string
  value: string
  options: string[]
  placeholder: string
  onSelect: (value: string) => void
  onAdd: (value: string) => Promise<boolean>
  onEdit: (previous: string, value: string) => Promise<boolean>
  onDelete: (value: string) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [newValue, setNewValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [managing, setManaging] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const popoverStyle = useAnchoredPopover(open, trigger, popover)
  const uid = useId().replaceAll(':', '')
  const slug = label.toLowerCase().replaceAll(' ', '-')
  const labelId = slug + '-label-' + uid
  const popoverId = 'picker-' + slug + '-' + uid
  const listboxId = popoverId + '-listbox'
  const titleId = popoverId + '-title'
  const optionId = (index: number) => listboxId + '-option-' + index
  const visible = options.filter(option => option.toLowerCase().includes(search.trim().toLowerCase()))

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!root.current?.contains(target) && !popover.current?.contains(target)) setOpen(false)
    }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        root.current?.querySelector<HTMLButtonElement>('.picker-trigger')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    requestAnimationFrame(() => searchInput.current?.focus())
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open, adding])

  const select = (option: string) => {
    onSelect(option)
    setSearch('')
    setNewValue('')
    setAdding(false)
    setManaging(false)
    setEditing(null)
    setDeleting(null)
    setOpen(false)
    requestAnimationFrame(() => trigger.current?.focus())
  }

  const saveNew = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const cleaned = newValue.trim()
    if (!cleaned || saving) return
    const existing = options.find(option => option.toLowerCase() === cleaned.toLowerCase())
    if (existing) return select(existing)
    setSaving(true)
    try {
      if (await onAdd(cleaned)) select(cleaned)
    } finally {
      setSaving(false)
    }
  }

  const saveEdit = async (event: FormEvent<HTMLFormElement>, previous: string) => {
    event.preventDefault()
    const cleaned = newValue.trim()
    if (!cleaned || saving) return
    if (options.some(option => option !== previous && option.toLowerCase() === cleaned.toLowerCase())) return
    if (cleaned === previous) { setEditing(null); return }
    setSaving(true)
    try {
      if (await onEdit(previous, cleaned)) {
        if (value === previous) onSelect(cleaned)
        setEditing(null)
        setNewValue('')
      }
    } finally { setSaving(false) }
  }

  const removeOption = async (option: string) => {
    if (saving) return
    setSaving(true)
    try {
      if (await onDelete(option)) {
        if (value === option) onSelect('')
        setDeleting(null)
      }
    } finally { setSaving(false) }
  }

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    // The popover is portalled to document.body, so query it rather than root.
    const items = Array.from(popover.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') || [])
    if (!items.length) return
    event.preventDefault()
    if (event.key === 'Home') { items[0].focus(); return }
    if (event.key === 'End') { items[items.length - 1].focus(); return }
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(current + step + items.length) % items.length].focus()
  }

  return <div className="addable-picker" ref={root} onKeyDown={moveFocus}>
    <span className="picker-label" id={labelId}>{label}<em>Required</em></span>
    <button ref={trigger} type="button" className={'picker-trigger touch-target ' + (value ? 'has-value ' : '') + (open ? 'picker-open' : '')}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={listboxId}
      aria-labelledby={labelId} onClick={() => { setOpen(current => !current); setAdding(false); setSearch(''); setManaging(false); setEditing(null); setDeleting(null) }}>
      <span className="picker-trigger-value">{value || placeholder}</span><b className={'picker-chevron load-chevron chevron-button ' + (open ? 'is-open' : '')} aria-hidden="true">{open ? '⌃' : '⌄'}</b>
    </button>
    {open && createPortal(<div ref={popover} style={popoverStyle} className="picker-popover" role="dialog" aria-modal="false" aria-labelledby={titleId} id={popoverId} onKeyDown={moveFocus}>
      <div className="picker-popover-title"><span><strong id={titleId}>Choose {label.toLowerCase()}</strong><small>Search, select, or add a new option.</small></span>
        <button type="button" className="picker-close touch-target" aria-label={'Close ' + label.toLowerCase() + ' options'} onClick={() => { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()) }}>×</button>
      </div>
      {!adding && <label className="picker-search"><Icon name="search" size={16}/><input ref={searchInput} value={search} onChange={event => setSearch(event.target.value)} placeholder={'Search ' + label.toLowerCase()} role="combobox" aria-expanded={open} aria-controls={listboxId} aria-autocomplete="list" aria-label={'Search ' + label.toLowerCase() + ' options'}/></label>}
      {adding ? <form className="picker-add-form" onSubmit={saveNew}>
        <label>New {label.toLowerCase()}<input autoFocus required maxLength={160} value={newValue} onChange={event => setNewValue(event.target.value)} placeholder={'Enter ' + label.toLowerCase()}/></label>
        <div><button type="button" className="button secondary touch-target" onClick={() => { setAdding(false); setNewValue('') }}>Back</button><button type="submit" className="button primary touch-target" disabled={saving || !newValue.trim()}>{saving ? 'Saving…' : 'Save & select'}</button></div>
      </form> : <>
        <div className="picker-options" role="listbox" id={listboxId} aria-labelledby={labelId} aria-label={label + ' options'}>
          {visible.map((option, index) => <div className="picker-option-row" role="presentation" key={option}>
            {editing === option ? <form className="picker-option-edit" onSubmit={event => void saveEdit(event, option)}>
              <input autoFocus aria-label={'Edit ' + label.toLowerCase()} maxLength={160} value={newValue} onChange={event => setNewValue(event.target.value)} />
              <button type="submit" className="touch-target" disabled={saving || !newValue.trim()} aria-label="Save name">✓</button>
              <button type="button" className="touch-target" disabled={saving} onClick={() => { setEditing(null); setNewValue('') }} aria-label="Cancel editing">×</button>
            </form> : <>
              <button type="button" role="option" id={optionId(index)} aria-selected={option === value} aria-posinset={index + 1} aria-setsize={visible.length} className={'picker-option touch-target ' + (option === value ? 'selected' : '')} onClick={() => select(option)}>
                <span className="picker-option-icon" aria-hidden="true">{label === 'Supplier name' ? 'S' : label === 'Category' ? 'C' : 'P'}</span>
                <span className="picker-option-copy"><strong>{option}</strong><small>{label}</small></span>{option === value && <b className="picker-option-check" aria-hidden="true">✓</b>}
              </button>
              {managing && <div className="picker-option-actions">
                <button type="button" className="touch-target" aria-label={'Edit ' + option} title="Edit" onClick={() => { setDeleting(null); setEditing(option); setNewValue(option) }}>✎</button>
                <button type="button" className="touch-target" aria-label={'Delete ' + option} title="Delete" onClick={() => { setEditing(null); setDeleting(deleting === option ? null : option) }}>×</button>
              </div>}
            </>}
            {deleting === option && <div className="picker-delete-confirm"><span>Delete <strong>{option}</strong> from this list?</span><button type="button" className="button danger touch-target" disabled={saving} onClick={() => void removeOption(option)}>{saving ? 'Deleting…' : 'Delete'}</button><button type="button" className="button secondary touch-target" disabled={saving} onClick={() => setDeleting(null)}>Cancel</button></div>}
          </div>)}
          {!visible.length && <p className="picker-no-results" role="status">{search ? 'No matches. Add a new option below.' : 'No options yet. Add one below.'}</p>}
        </div>
        <div className="picker-footer-actions">
          <button type="button" className="picker-add-button touch-target" onClick={() => { setNewValue(search.trim()); setAdding(true); setManaging(false) }}><span>＋</span>Add new {label.toLowerCase()}</button>
          <button type="button" className={'picker-manage-button touch-target ' + (managing ? 'active' : '')} disabled={!options.length} aria-pressed={managing} onClick={() => { setManaging(current => !current); setEditing(null); setDeleting(null) }}>{managing ? 'Done' : 'Edit'}</button>
        </div>
      </>}
    </div>, document.body)}
  </div>
}
