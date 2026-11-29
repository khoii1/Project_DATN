import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "../components/common/ConfirmDialog";

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: "warning" | "danger";
}

interface UiFeedbackContextValue {
  notifySuccess: (message: string) => void;
  notifyError: (message: string) => void;
  notifyInfo: (message: string) => void;
  confirmAction: (options: ConfirmOptions) => Promise<boolean>;
}

const UiFeedbackContext = createContext<UiFeedbackContextValue | undefined>(undefined);

export function UiFeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const [confirmState, setConfirmState] = useState<{
    options: ConfirmOptions;
    resolve: (value: boolean) => void;
  } | null>(null);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (tone: ToastTone, rawMessage: string) => {
      const message = rawMessage.trim();
      if (!message) return;
      const id = nextId.current++;
      setToasts((current) => [...current.slice(-3), { id, tone, message }]);
      window.setTimeout(() => dismissToast(id), 4000);
    },
    [dismissToast],
  );

  const notifySuccess = useCallback((message: string) => pushToast("success", message), [pushToast]);
  const notifyError = useCallback((message: string) => pushToast("error", message), [pushToast]);
  const notifyInfo = useCallback((message: string) => pushToast("info", message), [pushToast]);

  const confirmAction = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ options, resolve });
    });
  }, []);

  const closeConfirm = (result: boolean) => {
    setConfirmState((current) => {
      current?.resolve(result);
      return null;
    });
  };

  return (
    <UiFeedbackContext.Provider value={{ notifySuccess, notifyError, notifyInfo, confirmAction }}>
      {children}

      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2.5 sm:right-6 sm:top-6"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm font-semibold shadow-lg backdrop-blur-md transition-all ${
              item.tone === "success"
                ? "border-emerald-200 bg-white/95 text-emerald-900 shadow-emerald-950/10"
                : item.tone === "error"
                  ? "border-red-200 bg-white/95 text-red-900 shadow-red-950/10"
                  : "border-sky-200 bg-white/95 text-sky-900 shadow-sky-950/10"
            }`}
          >
            {item.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            ) : item.tone === "error" ? (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            ) : (
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
            )}
            <p className="min-w-0 flex-1 leading-5">{item.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              aria-label="Đóng thông báo"
              className="rounded-lg p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {confirmState && (
        <ConfirmDialog
          title={confirmState.options.title}
          description={confirmState.options.description}
          confirmLabel={confirmState.options.confirmLabel ?? "Xác nhận"}
          tone={confirmState.options.tone ?? "danger"}
          onCancel={() => closeConfirm(false)}
          onConfirm={async () => closeConfirm(true)}
        />
      )}
    </UiFeedbackContext.Provider>
  );
}

export function useUiFeedback(): UiFeedbackContextValue {
  const ctx = useContext(UiFeedbackContext);
  if (!ctx) {
    throw new Error("useUiFeedback must be used within UiFeedbackProvider");
  }
  return ctx;
}
