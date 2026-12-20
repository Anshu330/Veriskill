import React from 'react'
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'
import { useApp } from '../context/AppContext'

export default function ToastContainer() {
  const { toasts, dismissToast } = useApp()
  if (toasts.length === 0) return null

  return (
    <div className="toast-container no-print" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.type}`}>
          {toast.type === 'success' && <CheckCircle2 size={17} color="#34d399" />}
          {toast.type === 'warning' && <AlertTriangle size={17} color="#f59e0b" />}
          {toast.type === 'info' && <Info size={17} color="#a78bfa" />}
          <span style={{ flex: 1 }}>{toast.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            style={{ color: 'var(--text-muted)', display: 'flex' }}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  )
}
