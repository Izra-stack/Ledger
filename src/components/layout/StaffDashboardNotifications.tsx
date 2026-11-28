import { useEffect, useId, useRef, useState } from 'react'
import { NotificationBell } from '../../components/layout/OwnerNotifications'
import closeIcon from '../../assets/icons/Close.svg'

import { staffRequestUpdates } from '../../data/staffRequestUpdates'

const readKey = 'agriledger.staff.preview.notifications-read'

export default function StaffDashboardNotifications() {
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(() => {
    try { return sessionStorage.getItem(readKey) ? 0 : staffRequestUpdates.length }
    catch { return staffRequestUpdates.length }
  })
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const element = dialog.current!
    const opener = trigger.current
    element.showModal()
    title.current?.focus()
    return () => {
      element.close()
      opener?.focus()
    }
  }, [open])

  function close() {
    setOpen(false)
    setUnread(0)
    try { sessionStorage.setItem(readKey, 'true') } catch { /* Keep the read state in this view. */ }
  }

  return (
    <>
      <NotificationBell open={open} unread={unread} controls={id} trigger={trigger}
        onClick={() => setOpen(true)} modal />
      <dialog ref={dialog} id={id} className="staff-notification-dialog" aria-labelledby={id + '-title'}
        onCancel={event => { event.preventDefault(); close() }}>
        <button className="staff-notification-close" type="button" aria-label="Close notifications" onClick={close}>
          <img src={closeIcon} alt="" />
        </button>
        <h2 ref={title} id={id + '-title'} tabIndex={-1}>Notifications</h2>
        <p>Deletion request updates</p>
        <ul>{staffRequestUpdates.map(update => (
          <li key={update.record}><span>{update.status} · {update.record}</span><strong>{update.detail}</strong></li>
        ))}</ul>
        <footer><a href="/staff/deletion-requests" onClick={close}>View requests</a></footer>
      </dialog>
    </>
  )
}
