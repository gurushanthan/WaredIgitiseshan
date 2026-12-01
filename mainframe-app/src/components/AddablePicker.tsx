import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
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
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const items = Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') || [])
    if (!items.length) return
    event.preventDefault()
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(current + step + items.length) % items.length].focus()
  }

  return <div className="addable-picker" ref={root} onKeyDown={moveFocus}>
    <span className="picker-label" id={label.toLowerCase().replaceAll(' ', '-') + '-label'}>{label}<em>Required</em></span>
    <button ref={trigger} type="button" className={'picker-trigger ' + (value ? 'has-value ' : '') + (open ? 'picker-open' : '')}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={'picker-' + label.toLowerCase().replaceAll(' ', '-')}
      aria-labelledby={label.toLowerCase().replaceAll(' ', '-') + '-label'} onClick={() => { setOpen(current => !current); setAdding(false); setSearch(''); setManaging(false); setEditing(null); setDeleting(null) }}>
      <span>{value || placeholder}</span><b aria-hidden="true">{open ? '⌃' : '⌄'}</b>
    </button>
    {open && createPortal(<div ref={popover} style={popoverStyle} className="picker-popover" role="dialog" aria-label={'Choose ' + label.toLowerCase()} id={'picker-' + label.toLowerCase().replaceAll(' ', '-')}>
      <div className="picker-popover-title"><span><strong>Choose {label.toLowerCase()}</strong><small>Search, select, or add a new option.</small></span>
        <button type="button" aria-label={'Close ' + label.toLowerCase() + ' options'} onClick={() => { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()) }}>×</button>
      </div>
      {!adding && <label className="picker-search"><Icon name="search" size={16}/><input ref={searchInput} value={search} onChange={event => setSearch(event.target.value)} placeholder={'Search ' + label.toLowerCase()} aria-label={'Search ' + label.toLowerCase() + ' options'}/></label>}
      {adding ? <form className="picker-add-form" onSubmit={saveNew}>
        <label>New {label.toLowerCase()}<input autoFocus required maxLength={160} value={newValue} onChange={event => setNewValue(event.target.value)} placeholder={'Enter ' + label.toLowerCase()}/></label>
        <div><button type="button" onClick={() => { setAdding(false); setNewValue('') }}>Back</button><button type="submit" disabled={saving || !newValue.trim()}>{saving ? 'Saving…' : 'Save & select'}</button></div>
      </form> : <>
        <div className="picker-options" role="listbox" aria-label={label + ' options'}>
          {visible.map(option => <div className="picker-option-row" key={option}>
            {editing === option ? <form className="picker-option-edit" onSubmit={event => void saveEdit(event, option)}>
              <input autoFocus aria-label={'Edit ' + label.toLowerCase()} maxLength={160} value={newValue} onChange={event => setNewValue(event.target.value)} />
              <button type="submit" disabled={saving || !newValue.trim()} aria-label="Save name">✓</button>
              <button type="button" disabled={saving} onClick={() => { setEditing(null); setNewValue('') }} aria-label="Cancel editing">×</button>
            </form> : <>
              <button type="button" role="option" aria-selected={option === value} className={'picker-option ' + (option === value ? 'selected' : '')} onClick={() => select(option)}>
                <span className="picker-option-icon">{label === 'Supplier name' ? 'S' : label === 'Category' ? 'C' : 'P'}</span>
                <span><strong>{option}</strong><small>{label}</small></span>{option === value && <b aria-label="Selected">✓</b>}
              </button>
              {managing && <div className="picker-option-actions">
                <button type="button" aria-label={'Edit ' + option} title="Edit" onClick={() => { setDeleting(null); setEditing(option); setNewValue(option) }}>✎</button>
                <button type="button" aria-label={'Delete ' + option} title="Delete" onClick={() => { setEditing(null); setDeleting(deleting === option ? null : option) }}>×</button>
              </div>}
            </>}
            {deleting === option && <div className="picker-delete-confirm"><span>Delete <strong>{option}</strong> from this list?</span><button type="button" disabled={saving} onClick={() => void removeOption(option)}>{saving ? 'Deleting…' : 'Delete'}</button><button type="button" disabled={saving} onClick={() => setDeleting(null)}>Cancel</button></div>}
          </div>)}
          {!visible.length && <p className="picker-no-results">{search ? 'No matches. Add a new option below.' : 'No options yet. Add one below.'}</p>}
        </div>
        <div className="picker-footer-actions">
          <button type="button" className="picker-add-button" onClick={() => { setNewValue(search.trim()); setAdding(true); setManaging(false) }}><span>＋</span>Add new {label.toLowerCase()}</button>
          <button type="button" className={'picker-manage-button ' + (managing ? 'active' : '')} disabled={!options.length} aria-pressed={managing} onClick={() => { setManaging(current => !current); setEditing(null); setDeleting(null) }}>{managing ? 'Done' : 'Edit'}</button>
        </div>
      </>}
    </div>, document.body)}
  </div>
}
