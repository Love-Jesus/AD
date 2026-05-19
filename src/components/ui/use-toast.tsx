import { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { createPortal } from 'react-dom';

interface ToastProps {
  title: string;
  description?: string;
  duration?: number;
  type?: 'default' | 'success' | 'error' | 'warning';
}

interface ToastState extends ToastProps {
  id: string;
  visible: boolean;
}

// Create a global state for toasts
let toasts: ToastState[] = [];
let listeners: (() => void)[] = [];

const notifyListeners = () => {
  listeners.forEach(listener => listener());
};

export const toast = (props: ToastProps) => {
  const id = Math.random().toString(36).substring(2, 9);
  const newToast: ToastState = {
    id,
    visible: true,
    duration: 5000, // Default duration
    type: 'default',
    ...props
  };
  
  toasts = [...toasts, newToast];
  notifyListeners();
  
  // Auto-dismiss after duration
  setTimeout(() => {
    dismissToast(id);
  }, newToast.duration);
  
  return id;
};

export const dismissToast = (id: string) => {
  toasts = toasts.map(t => 
    t.id === id ? { ...t, visible: false } : t
  );
  notifyListeners();
  
  // Remove from array after animation
  setTimeout(() => {
    toasts = toasts.filter(t => t.id !== id);
    notifyListeners();
  }, 300);
};

export const useToast = () => {
  const [, setForceUpdate] = useState({});
  
  useEffect(() => {
    const listener = () => setForceUpdate({});
    listeners.push(listener);
    
    return () => {
      listeners = listeners.filter(l => l !== listener);
    };
  }, []);
  
  return {
    toasts: toasts.filter(t => t.visible),
    toast,
    dismiss: dismissToast
  };
};

function ToastContainer() {
  const { toasts, dismiss } = useToast();
  
  if (toasts.length === 0) return null;

  const getToastTone = (type: ToastState['type']) => {
    switch (type) {
      case 'success':
        return {
          Icon: CheckCircle2,
          iconClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300',
          ringClass: 'ring-emerald-500/18'
        };
      case 'error':
        return {
          Icon: XCircle,
          iconClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-300',
          ringClass: 'ring-rose-500/18'
        };
      case 'warning':
        return {
          Icon: AlertTriangle,
          iconClass: 'bg-amber-500/14 text-amber-600 dark:text-amber-300',
          ringClass: 'ring-amber-500/20'
        };
      default:
        return {
          Icon: Info,
          iconClass: 'bg-primary/10 text-primary',
          ringClass: 'ring-border/70'
        };
    }
  };
  
  return createPortal(
    <div className="fixed right-4 top-4 z-50 flex w-[calc(100%-2rem)] max-w-[390px] flex-col gap-2.5 sm:right-5 sm:top-5">
      {toasts.map(toast => {
        const { Icon, iconClass, ringClass } = getToastTone(toast.type);
        return (
        <div 
          key={toast.id}
          className={`
            relative flex items-start gap-3 rounded-2xl border border-border/70 bg-background/92 p-3.5 pr-9
            shadow-[0_20px_55px_-28px_rgba(2,6,23,0.55),0_8px_22px_-18px_rgba(2,6,23,0.45)]
            ring-1 backdrop-blur-xl animate-in fade-in slide-in-from-top-3
            dark:bg-card/94 ${ringClass}
          `}
        >
          <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${iconClass}`}>
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[0.92rem] font-semibold leading-5 tracking-[-0.01em] text-foreground">{toast.title}</h3>
            {toast.description && (
              <p className="mt-1 text-sm leading-5 text-muted-foreground">{toast.description}</p>
            )}
          </div>
          <button 
            onClick={() => dismiss(toast.id)}
            className="absolute right-3 top-3 flex h-5 w-5 shrink-0 items-center justify-center border-0 bg-transparent p-0 text-muted-foreground shadow-none transition hover:bg-transparent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
          >
            <X className="h-3.5 w-3.5" />
            <span className="sr-only">Close</span>
          </button>
        </div>
        );
      })}
    </div>,
    document.body
  );
}

export function Toaster() {
  const [isMounted, setIsMounted] = useState(false);
  
  useEffect(() => {
    setIsMounted(true);
    return () => setIsMounted(false);
  }, []);
  
  if (!isMounted) return null;
  
  return <ToastContainer />;
}
