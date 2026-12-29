import { X } from 'lucide-react'
import { t } from '../strings'
import { Button, Modal } from './base'
import { closeToast, confirmRequest, toasts } from './feedback'

export function ToastHost() {
  const item = toasts.use()
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-3 md:bottom-6">
      {item && (
        <div key={item.id} className="pointer-events-auto flex max-w-lg items-center gap-1 rounded-lg bg-ink py-1 pr-1 pl-4 text-bg shadow-lg">
          <span className="py-2">{item.text}</span>
          {item.action && (
            <button
              type="button"
              className="btn underline underline-offset-4"
              onClick={() => {
                item.action!.run()
                closeToast()
              }}
            >
              {item.action.label}
            </button>
          )}
          <button type="button" className="btn btn-icon" aria-label={t.common.close} onClick={closeToast}>
            <X size={18} aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}

export function ConfirmHost() {
  const r = confirmRequest.use()
  if (!r) return null
  const done = (value: string | null) => {
    confirmRequest.set(null)
    r.resolve(value)
  }
  return (
    <Modal title={r.title} onClose={() => done(null)}>
      {r.body && <p className="mb-5">{r.body}</p>}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
        {r.options.map((o) => (
          <Button key={o.value} variant={o.danger ? 'danger' : 'primary'} onClick={() => done(o.value)}>
            {o.label}
          </Button>
        ))}
        <Button onClick={() => done(null)} autoFocus>
          {t.common.cancel}
        </Button>
      </div>
    </Modal>
  )
}

