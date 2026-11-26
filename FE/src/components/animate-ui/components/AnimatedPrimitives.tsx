import React from 'react';
import { Accordion, Modal, Switch, Tabs } from '@heroui/react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-wrap items-center justify-between gap-4 pb-1"
    >
      <div className="space-y-1 min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--foreground)]">
          {title}
        </h1>
        {description && <p className="text-xs sm:text-sm text-[var(--muted)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </motion.div>
  );
}

export function AnimatedCard({
  children,
  className,
  onClick,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  shine?: boolean;
  tilt?: boolean;
  delay?: number;
  onClick?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={onClick ? { y: -2 } : undefined}
      whileTap={onClick ? { scale: 0.99 } : undefined}
      transition={{
        duration: 0.22,
        ease: [0.22, 1, 0.36, 1],
        delay: Math.min(delay, 0.12),
      }}
      onClick={onClick}
      className={cn(
        'min-w-0 rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors',
        onClick
          ? 'hover:border-[var(--accent)]/45 hover:bg-[var(--surface-secondary)]/45 hover:shadow-md cursor-pointer'
          : '',
        className
      )}
    >
      {children}
    </motion.div>
  );
}

export function HeroSurfaceCard({
  title,
  description,
  icon,
  headerAction,
  children,
  className,
}: {
  title: string;
  description?: string;
  icon?: IconsaxName;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className={cn('min-w-0 h-full', className)}
    >
      <div className="h-full flex flex-col bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.06)] overflow-hidden">
        <div className="flex flex-row flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[var(--separator)]">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {icon && (
              <div className="w-8 h-8 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0 mt-0.5">
                <AnimatedIconsax name={icon} size={16} />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--foreground)] leading-snug">
                {title}
              </h2>
              {description && (
                <p className="text-xs text-[var(--muted)] mt-0.5 leading-snug">
                  {description}
                </p>
              )}
            </div>
          </div>
          {headerAction && <div className="shrink-0 flex items-center">{headerAction}</div>}
        </div>
        <div className="p-5 flex-1 flex flex-col min-w-0">{children}</div>
      </div>
    </motion.div>
  );
}

export function AnimatedTabs<T extends string>({
  tabs,
  value,
  onChange,
  wrap = false,
  className,
}: {
  tabs: Array<{ id: T; label: string; icon?: IconsaxName }>;
  value: T;
  onChange: (id: T) => void;
  wrap?: boolean;
  layoutId?: string;
  className?: string;
}) {
  return (
    <Tabs
      selectedKey={value}
      onSelectionChange={(key) => onChange(String(key) as T)}
      className={cn('w-fit max-w-full min-w-0', className)}
    >
      <Tabs.ListContainer className="w-full max-w-full bg-transparent rounded-none p-0 overflow-x-auto">
        <Tabs.List
          aria-label="Navegação por abas"
          className={cn(
            'bg-[var(--surface-secondary)] border border-[var(--border)] p-1 rounded-xl gap-1',
            wrap ? 'flex flex-wrap w-full min-w-0' : 'inline-flex w-max min-w-full flex-nowrap'
          )}
        >
          {tabs.map((tab) => (
            <Tabs.Tab
              key={tab.id}
              id={tab.id}
              className="w-auto shrink-0 whitespace-nowrap text-xs font-medium px-3 py-1.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-[var(--muted)] data-[selected=true]:text-[var(--foreground)] data-[hovered=true]:text-[var(--foreground)] cursor-pointer"
            >
              {tab.icon && <AnimatedIconsax name={tab.icon} size={14} />}
              <span>{tab.label}</span>
              <Tabs.Indicator className="rounded-lg bg-[var(--surface)] border border-[var(--border)] shadow-sm" />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
    </Tabs>
  );
}

export function AnimatedSwitch({
  checked,
  onCheckedChange,
  label,
  description,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  label?: string;
  description?: string;
}) {
  return (
    <Switch
      isSelected={checked}
      onChange={onCheckedChange}
      size="sm"
      className="w-fit max-w-full min-w-0 cursor-pointer select-none"
    >
      <Switch.Content className="inline-flex items-start gap-2.5 max-w-full min-w-0">
        <Switch.Control className="shrink-0 mt-0.5">
          <Switch.Thumb />
        </Switch.Control>
        {(label || description) && (
          <span className="flex flex-col gap-0.5 min-w-0">
            {label && (
              <span className="text-xs font-medium text-[var(--foreground)] leading-snug min-w-0 break-words">
                {label}
              </span>
            )}
            {description && (
              <span className="text-[11px] text-[var(--muted)] leading-snug min-w-0 break-words">
                {description}
              </span>
            )}
          </span>
        )}
      </Switch.Content>
    </Switch>
  );
}

export function AnimatedAccordion({
  title,
  icon,
  defaultOpen = false,
  children,
}: {
  title: string;
  icon?: IconsaxName;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Accordion
      defaultExpandedKeys={defaultOpen ? ['item'] : []}
      className="rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] overflow-hidden"
    >
      <Accordion.Item id="item">
        <Accordion.Heading>
          <Accordion.Trigger className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-secondary)] cursor-pointer">
            <span className="flex items-center gap-2">
              {icon && <AnimatedIconsax name={icon} size={16} className="text-[var(--accent)]" />}
              <span>{title}</span>
            </span>
            <Accordion.Indicator />
          </Accordion.Trigger>
        </Accordion.Heading>
        <Accordion.Panel>
          <Accordion.Body className="p-4 border-t border-[var(--separator)] space-y-3">
            {children}
          </Accordion.Body>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}

const SHEET_SIZE_CLASSES = {
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
  '3xl': 'max-w-6xl',
} as const;

export function AnimatedSheet({
  open,
  onClose,
  onBeforeClose,
  title,
  subtitle,
  icon,
  badge,
  headerExtra,
  size = 'lg',
  noBodyPadding = false,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onBeforeClose?: () => boolean;
  title: string;
  subtitle?: string;
  icon?: IconsaxName;
  badge?: React.ReactNode;
  headerExtra?: React.ReactNode;
  size?: 'md' | 'lg' | 'xl' | '2xl' | '3xl';
  noBodyPadding?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const maxWidthClass = SHEET_SIZE_CLASSES[size];
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          if (onBeforeClose && !onBeforeClose()) return;
          onClose();
        }
      }}
    >
      <Modal.Backdrop variant="blur" className="bg-black/70 backdrop-blur-sm">
        <Modal.Container
          placement="center"
          scroll="inside"
          className="w-full max-w-full p-2 sm:p-6 mx-auto"
        >
          <Modal.Dialog
            className={cn(
              'w-full max-h-[92dvh] flex flex-col overflow-hidden bg-[var(--overlay)] border border-[var(--border)] text-[var(--overlay-foreground)] rounded-2xl shadow-2xl p-0',
              noBodyPadding && 'h-[min(860px,90dvh)]',
              maxWidthClass
            )}
          >
            <Modal.CloseTrigger
              aria-label="Fechar janela"
              className="z-20 end-3.5 top-3.5 w-8 h-8 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-tertiary)]"
            />
            <Modal.Header className="shrink-0 bg-[var(--surface)] border-b border-[var(--separator)] px-5 sm:px-6 pt-4 pb-3.5 pr-14 min-w-0 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3 min-w-0">
                <div className="flex items-start gap-3 min-w-0">
                  {icon && (
                    <div className="w-9 h-9 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0 mt-0.5">
                      <AnimatedIconsax name={icon} size={18} variant="Bulk" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <Modal.Heading className="text-sm sm:text-base font-bold text-[var(--foreground)] break-words leading-snug">
                        {title}
                      </Modal.Heading>
                      {badge}
                    </div>
                    {subtitle && (
                      <div className="text-[11px] text-[var(--muted)] mt-0.5 break-all font-mono">
                        {subtitle}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              {headerExtra && <div className="w-full min-w-0">{headerExtra}</div>}
            </Modal.Header>
            <Modal.Body
              className={cn(
                'flex-1 min-h-0 m-0',
                noBodyPadding
                  ? 'p-0 overflow-hidden flex flex-col'
                  : 'overflow-y-auto overflow-x-hidden px-5 sm:px-6 py-5 space-y-4'
              )}
            >
              {children}
            </Modal.Body>
            {footer && (
              <Modal.Footer className="shrink-0 bg-[var(--surface)] border-t border-[var(--separator)] px-5 sm:px-6 py-3.5 mt-0 flex flex-wrap items-center justify-between gap-2.5">
                {footer}
              </Modal.Footer>
            )}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

export function AnimatedDialog({
  open,
  onClose,
  title,
  subtitle,
  icon,
  footer,
  size = 'md',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: IconsaxName;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}) {
  const widthClass = size === 'lg' ? 'max-w-2xl' : size === 'sm' ? 'max-w-md' : 'max-w-lg';
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Modal.Backdrop variant="blur" className="bg-black/70 backdrop-blur-sm">
        <Modal.Container placement="center" scroll="inside" className="w-full max-w-full p-3 sm:p-5 mx-auto">
          <Modal.Dialog
            className={cn(
              'w-full max-h-[90dvh] flex flex-col overflow-hidden bg-[var(--overlay)] border border-[var(--border)] text-[var(--overlay-foreground)] rounded-2xl shadow-2xl p-0',
              widthClass
            )}
          >
            <Modal.CloseTrigger
              aria-label="Fechar janela"
              className="z-20 end-3.5 top-3.5 w-8 h-8 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-tertiary)]"
            />
            <Modal.Header className="shrink-0 bg-[var(--surface)] border-b border-[var(--separator)] px-5 sm:px-6 pt-4 pb-3.5 pr-14 min-w-0 flex flex-row items-start gap-3">
              {icon && (
                <div className="w-8 h-8 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0 mt-0.5">
                  <AnimatedIconsax name={icon} size={16} variant="Bulk" />
                </div>
              )}
              <div className="min-w-0">
                <Modal.Heading className="text-sm sm:text-base font-bold text-[var(--foreground)] break-words">
                  {title}
                </Modal.Heading>
                {subtitle && <div className="text-[11px] text-[var(--muted)] mt-0.5">{subtitle}</div>}
              </div>
            </Modal.Header>
            <Modal.Body className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-5 sm:px-6 py-5 space-y-4 m-0">
              {children}
            </Modal.Body>
            {footer && (
              <Modal.Footer className="shrink-0 bg-[var(--surface)] border-t border-[var(--separator)] px-5 sm:px-6 py-3.5 mt-0 flex flex-wrap items-center justify-end gap-2">
                {footer}
              </Modal.Footer>
            )}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

export function AnimatedProgress({
  value,
  max = 100,
  className,
}: {
  value: number;
  max?: number;
  className?: string;
}) {
  const pct = Math.min(100, Math.max(0, Math.round((value / Math.max(1, max)) * 100)));
  return (
    <div
      className={cn(
        'w-full h-2 rounded-full bg-[var(--surface-secondary)] border border-[var(--border)] overflow-hidden',
        className
      )}
    >
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: pct / 100 }}
        transition={{ type: 'spring', stiffness: 220, damping: 28 }}
        style={{ transformOrigin: 'left center' }}
        className="w-full h-full rounded-full bg-[var(--accent)]"
      />
    </div>
  );
}
