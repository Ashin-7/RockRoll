import {
  forwardRef,
  InputHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import './controls.css';

function joinClasses(baseClass: string, className?: string) {
  return [baseClass, className].filter(Boolean).join(' ');
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={joinClasses('ui-input', className)} {...props} />;
});

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={joinClasses('ui-textarea', className)} {...props} />;
}
