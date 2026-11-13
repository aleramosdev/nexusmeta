import React from 'react';
import { Accordion, Card, Modal, Switch, Tabs } from '@heroui/react';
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
    <div className="flex flex-wrap items-center justify-between gap-4 pb-1">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--foreground)]">
          {title}
        </h1>
        {description && <p className="text-xs sm:text-sm text-[var(--muted)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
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
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1], delay: Math.min(delay, 0.12) }}
      onClick={onClick}
      className={cn(
        'rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] t-resize',
        onClick
          ? 'm-card-link hover:border-[var(--accent)]/40 hover:bg-[var(--surface-secondary)]/50 cursor-pointer'
          : 'm-nolift',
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
    <Card
      className={cn(
        'bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-[0_1px_2px_rgba(0,0,0,0.06)]',
        className
      )}
    >
      <Card.Header className="flex flex-row items-start justify-between gap-4 px-5 pt-5 pb-3 border-b border-[var(--separator)]">
        <div className="flex items-start gap-3">
          {icon && (
            <div className="w-8 h-8 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0 mt-0.5">
              <AnimatedIconsax name={icon} size={16} />
            </div>
          )}
          <div>
            <Card.Title className="text-sm font-semibold text-[var(--foreground)]">
              {title}
            </Card.Title>
            {description && (
              <Card.Description className="text-xs text-[var(--muted)] mt-0.5">
                {description}
              </Card.Description>
            )}
          </div>
        </div>
        {headerAction}
      </Card.Header>
      <Card.Content className="p-5">{children}</Card.Content>
    </Card>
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
      <Tabs.ListContainer className="w-full max-w-full overflow-x-auto pb-0.5">
        <Tabs.List
          aria-label="Navegação por abas"
          className={cn(
            'bg-[var(--surface-secondary)] border border-[var(--border)] p-1 rounded-xl gap-1',
            wrap ? 'flex flex-wrap !w-full !min-w-0' : 'inline-flex w-max min-w-full flex-nowrap'
          )}
        >
          {tabs.map((tab) => (
            <Tabs.Tab
              key={tab.id}
              id={tab.id}
              className="!w-auto shrink-0 whitespace-nowrap text-xs font-medium px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              {tab.icon && <AnimatedIconsax name={tab.icon} size={14} />}
              <span>{tab.label}</span>
              <Tabs.Indicator />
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
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  label?: string;
}) {
  return (
    <Switch
      isSelected={checked}
      onChange={onCheckedChange}
      size="sm"
      className="w-full max-w-full min-w-0 cursor-pointer select-none"
    >
      <Switch.Content className="flex items-start gap-2.5 w-full min-w-0">
        <Switch.Control className="shrink-0 mt-0.5">
          <Switch.Thumb />
        </Switch.Control>
        {label && (
          <span className="text-xs font-medium text-[var(--foreground)] leading-snug min-w-0 break-words">
            {label}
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
  md: '!max-w-lg',
  lg: '!max-w-2xl',
  xl: '!max-w-4xl',
  '2xl': '!max-w-5xl',
} as const;

export function AnimatedSheet({
  open,
  onClose,
  title,
  subtitle,
  size = 'lg',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl' | '2xl';
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const maxWidthClass = SHEET_SIZE_CLASSES[size];
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Modal.Backdrop className="bg-black/65 backdrop-blur-sm">
        <Modal.Container
          placement="center"
          scroll="inside"
          className={cn('!w-full p-2.5 sm:p-6 mx-auto', maxWidthClass)}
        >
          <Modal.Dialog
            className={cn(
              'w-full max-h-[90vh] flex flex-col overflow-hidden bg-[var(--overlay)] border border-[var(--border)] text-[var(--overlay-foreground)] rounded-2xl shadow-2xl p-4 sm:p-6',
              maxWidthClass
            )}
          >
            <Modal.CloseTrigger />
            <Modal.Header className="shrink-0 border-b border-[var(--separator)] pb-3.5 pr-10 min-w-0">
              <div className="min-w-0">
                <Modal.Heading className="text-base font-bold text-[var(--foreground)] break-words">
                  {title}
                </Modal.Heading>
                {subtitle && (
                  <div className="text-xs text-[var(--muted)] mt-0.5 break-all font-mono">{subtitle}</div>
                )}
              </div>
            </Modal.Header>
            <Modal.Body className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pt-4 pb-2 px-0.5 space-y-4 !m-0">
              {children}
            </Modal.Body>
            {footer && (
              <Modal.Footer className="shrink-0 border-t border-[var(--separator)] pt-3.5 mt-2 flex flex-wrap items-center justify-end gap-2">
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
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Modal.Backdrop className="bg-black/65 backdrop-blur-sm">
        <Modal.Container placement="center" scroll="inside" className="!w-full !max-w-lg p-3 sm:p-6 mx-auto">
          <Modal.Dialog className="w-full !max-w-lg max-h-[88vh] flex flex-col overflow-hidden bg-[var(--overlay)] border border-[var(--border)] text-[var(--overlay-foreground)] rounded-2xl shadow-2xl p-4 sm:p-6">
            <Modal.CloseTrigger />
            <Modal.Header className="shrink-0 border-b border-[var(--separator)] pb-3 pr-10 min-w-0">
              <Modal.Heading className="text-base font-bold text-[var(--foreground)] break-words">
                {title}
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pt-4 pb-1 px-0.5 space-y-4 !m-0">
              {children}
            </Modal.Body>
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
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        style={{ transformOrigin: 'left center' }}
        className="w-full h-full rounded-full bg-[var(--accent)]"
      />
    </div>
  );
}
