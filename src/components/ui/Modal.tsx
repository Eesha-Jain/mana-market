'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

interface ModalProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  compact?: boolean;
  className?: string;
  overlayClassName?: string;
  bodyClassName?: string;
  headerClassName?: string;
  headerInnerClassName?: string;
  subtitleClassName?: string;
  titleExtra?: ReactNode;
  footerClassName?: string;
  footerAfter?: ReactNode;
  afterPanel?: ReactNode;
  hideHeader?: boolean;
  hideClose?: boolean;
  bareBody?: boolean;
  closeOnOverlayClick?: boolean;
  /** When true, Escape and backdrop click do not close the modal. */
  dangerous?: boolean;
  overlayRole?: string;
  overlayAriaLive?: 'polite' | 'assertive' | 'off';
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false,
  compact = false,
  className = '',
  overlayClassName = '',
  bodyClassName = '',
  headerClassName = '',
  headerInnerClassName = '',
  subtitleClassName = '',
  titleExtra,
  footerClassName = '',
  footerAfter,
  afterPanel,
  hideHeader = false,
  hideClose = false,
  bareBody = false,
  closeOnOverlayClick = true,
  dangerous = false,
  overlayRole,
  overlayAriaLive,
}: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const dangerousRef = useRef(dangerous);
  onCloseRef.current = onClose;
  dangerousRef.current = dangerous;

  // Auto-focus once on mount only. Re-running when onClose identity changes
  // steals focus from inputs on every parent re-render (e.g. typing).
  useEffect(() => {
    previouslyFocused.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const panel = panelRef.current;
    const focusables = panel?.querySelectorAll<HTMLElement>(FOCUSABLE);
    const first = focusables?.[0];
    (first ?? panel)?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !dangerousRef.current) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || !panel) return;
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        el => !el.hasAttribute('disabled') && el.tabIndex !== -1,
      );
      if (!nodes.length) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const firstNode = nodes[0]!;
      const lastNode = nodes[nodes.length - 1]!;
      if (event.shiftKey && document.activeElement === firstNode) {
        event.preventDefault();
        lastNode.focus();
      } else if (!event.shiftKey && document.activeElement === lastNode) {
        event.preventDefault();
        firstNode.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused.current?.focus?.();
    };
  }, []);

  const allowOverlayClose = closeOnOverlayClick && !dangerous;

  const body = bareBody ? (
    children
  ) : (
    <div className={`modal-body${bodyClassName ? ` ${bodyClassName}` : ''}`}>
      {children}
    </div>
  );

  return (
    <div
      className={`modal-overlay${overlayClassName ? ` ${overlayClassName}` : ''}`}
      onClick={allowOverlayClose ? onClose : undefined}
      role={overlayRole ?? 'presentation'}
      aria-live={overlayAriaLive}
    >
      <div
        ref={panelRef}
        className={`modal${wide ? ' modal--wide' : ''}${compact ? ' modal--compact' : ''}${className ? ` ${className}` : ''}`}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title != null ? titleId : undefined}
        tabIndex={-1}
      >
        {!hideHeader && (
          <div className={`modal-header${headerClassName ? ` ${headerClassName}` : ''}`}>
            <div className={headerInnerClassName || undefined}>
              {titleExtra ? (
                <div className="photo-review-title-row">
                  {title != null && (
                    <h2 id={titleId} className="modal-title">
                      {title}
                    </h2>
                  )}
                  {titleExtra}
                </div>
              ) : (
                title != null && (
                  <h2 id={titleId} className="modal-title">
                    {title}
                  </h2>
                )
              )}
              {subtitle != null && (
                <p className={`modal-subtitle${subtitleClassName ? ` ${subtitleClassName}` : ''}`}>
                  {subtitle}
                </p>
              )}
            </div>
            {!hideClose && (
              <button className="modal-close" onClick={onClose} aria-label="Close">
                ✕
              </button>
            )}
          </div>
        )}

        {body}

        {footer != null && (
          <div className={`modal-footer${footerClassName ? ` ${footerClassName}` : ''}`}>
            {footer}
          </div>
        )}

        {footerAfter}
      </div>

      {afterPanel}
    </div>
  );
}
