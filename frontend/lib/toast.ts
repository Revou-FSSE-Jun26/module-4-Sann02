import toast from 'react-hot-toast';

/** Thin wrapper so components never import react-hot-toast directly. */
export function toastSuccess(message: string): string {
  return toast.success(message);
}

export function toastError(message: string): string {
  return toast.error(message);
}

export function toastLoading(message: string): string {
  return toast.loading(message);
}

export function toastDismiss(id?: string): void {
  toast.dismiss(id);
}
