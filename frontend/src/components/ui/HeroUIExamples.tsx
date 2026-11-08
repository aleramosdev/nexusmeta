"use client";

import React, { useState, useMemo } from 'react';
import {
  Button,
  Calendar,
  Disclosure,
  Dropdown,
  Label,
  InputOTP,
  Modal,
  Skeleton,
  Table,
  Tabs,
  TextArea,
  TextField,
  Typography,
  Chip,
  Avatar,
  Checkbox,
  toast,
} from '@heroui/react';
import type { Selection, SortDescriptor } from '@heroui/react';
import { Icon } from '@iconify/react';
import { QrCode } from '@gravity-ui/icons';

// 3. Variação de botões HeroUI
export function ButtonVariantsDemo() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="primary">Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="tertiary">Tertiary</Button>
      <Button variant="outline">Outline</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="danger">Danger</Button>
      <Button variant="danger-soft">Danger Soft</Button>
    </div>
  );
}

// 4. Social Media HeroUI Buttons
export function SocialAuthButtons() {
  return (
    <div className="flex w-full max-w-xs flex-col gap-3">
      <Button className="w-full gap-2.5 font-medium" variant="tertiary">
        <Icon icon="devicon:google" className="h-4 w-4" />
        <span>Sign in with Google</span>
      </Button>
      <Button className="w-full gap-2.5 font-medium" variant="tertiary">
        <Icon icon="mdi:github" className="h-4 w-4" />
        <span>Sign in with GitHub</span>
      </Button>
      <Button className="w-full gap-2.5 font-medium" variant="tertiary">
        <Icon icon="ion:logo-apple" className="h-4 w-4" />
        <span>Sign in with Apple</span>
      </Button>
    </div>
  );
}

// 5. Calendário HeroUI Customizado
export function HeroUICalendar({ ariaLabel = "Calendário" }: { ariaLabel?: string }) {
  return (
    <Calendar
      aria-label={ariaLabel}
      className="w-full max-w-[280px] rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#161822] p-3 shadow-sm ring-1 ring-[var(--accent)]/10"
    >
      <Calendar.Header className="px-0.5 pb-3 flex items-center justify-between">
        <Calendar.Heading className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100" />
        <div className="flex items-center gap-1">
          <Calendar.NavButton
            className="text-slate-500 hover:text-[var(--accent)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-lg p-1 transition-all active:scale-95"
            slot="previous"
          />
          <Calendar.NavButton
            className="text-slate-500 hover:text-[var(--accent)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-lg p-1 transition-all active:scale-95"
            slot="next"
          />
        </div>
      </Calendar.Header>
      <Calendar.Grid>
        <Calendar.GridHeader>
          {(day) => (
            <Calendar.HeaderCell className="pb-2 text-[11px] font-semibold text-slate-400">
              {day}
            </Calendar.HeaderCell>
          )}
        </Calendar.GridHeader>
        <Calendar.GridBody>
          {(date) => (
            <Calendar.Cell
              className="text-xs rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/[0.06] data-[selected=true]:bg-[var(--accent)] data-[selected=true]:text-white font-medium p-1 text-center transition-colors"
              date={date}
            />
          )}
        </Calendar.GridBody>
      </Calendar.Grid>
    </Calendar>
  );
}

// 6. QR Code de Pagamentos com Disclosure HeroUI
export function PaymentQrCodeDisclosure({
  qrCodeBase64,
  qrCodeText,
  amount,
  onCopy,
}: {
  qrCodeBase64?: string;
  qrCodeText?: string;
  amount?: number;
  onCopy?: () => void;
}) {
  const [isExpanded, setIsExpanded] = useState(true);

  return (
    <div className="w-full text-center">
      <Disclosure isExpanded={isExpanded} onExpandedChange={setIsExpanded}>
        <Disclosure.Heading>
          <Button slot="trigger" variant="secondary" className="gap-2 font-semibold text-xs">
            <QrCode className="h-4 w-4 text-[var(--accent)]" />
            <span>Visualizar QR Code PIX</span>
            <Disclosure.Indicator />
          </Button>
        </Disclosure.Heading>
        <Disclosure.Content>
          <Disclosure.Body className="shadow-panel flex flex-col items-center rounded-3xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#141620] p-5 text-center mt-3 space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aponte a câmera do aplicativo do seu banco para ler o QR Code PIX abaixo:
            </p>
            {qrCodeBase64 ? (
              <img
                alt="QR Code PIX Mercado Pago"
                className="aspect-square w-full max-w-[200px] object-cover rounded-xl border border-black/[0.06] dark:border-white/[0.08] p-2 bg-white"
                src={`data:image/png;base64,${qrCodeBase64}`}
              />
            ) : (
              <div className="aspect-square w-48 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400">
                <QrCode className="h-16 w-16" />
              </div>
            )}
            {amount !== undefined && (
              <p className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                Valor: R$ {Number(amount).toFixed(2).replace('.', ',')}
              </p>
            )}
            {onCopy && qrCodeText && (
              <Button className="mt-2 gap-2" variant="primary" size="sm" onPress={onCopy}>
                <Icon icon="gravity-ui:copy" className="h-4 w-4" />
                <span>Copiar Código PIX</span>
              </Button>
            )}
          </Disclosure.Body>
        </Disclosure.Content>
      </Disclosure>
    </div>
  );
}

// 7. Dropdown Menu HeroUI
export function ActionsDropdown({
  onAction,
  triggerLabel = "Opções",
}: {
  onAction?: (key: string) => void;
  triggerLabel?: string;
}) {
  return (
    <Dropdown>
      <Button aria-label="Menu" variant="secondary" size="sm" className="gap-1.5 text-xs font-medium">
        <Icon icon="gravity-ui:ellipsis" className="h-3.5 w-3.5" />
        <span>{triggerLabel}</span>
      </Button>
      <Dropdown.Popover>
        <Dropdown.Menu onAction={(key) => onAction?.(String(key))}>
          <Dropdown.Item id="view" textValue="Visualizar">
            <Label className="flex items-center gap-2 text-xs">
              <Icon icon="gravity-ui:eye" className="h-3.5 w-3.5" />
              <span>Visualizar</span>
            </Label>
          </Dropdown.Item>
          <Dropdown.Item id="edit" textValue="Editar">
            <Label className="flex items-center gap-2 text-xs">
              <Icon icon="gravity-ui:pencil" className="h-3.5 w-3.5" />
              <span>Editar</span>
            </Label>
          </Dropdown.Item>
          <Dropdown.Item id="copy" textValue="Copiar">
            <Label className="flex items-center gap-2 text-xs">
              <Icon icon="gravity-ui:copy" className="h-3.5 w-3.5" />
              <span>Copiar dados</span>
            </Label>
          </Dropdown.Item>
          <Dropdown.Item id="delete" textValue="Excluir" variant="danger">
            <Label className="flex items-center gap-2 text-xs text-rose-500 font-medium">
              <Icon icon="gravity-ui:trash-bin" className="h-3.5 w-3.5" />
              <span>Excluir</span>
            </Label>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

// 11. Tabela HeroUI com ordenação, seleção e chips
export function HeroUITableDemo() {
  const statusColorMap: Record<string, "success" | "danger" | "warning"> = {
    Ativo: "success",
    Bloqueado: "danger",
    Pausado: "warning",
  };

  const [selectedKeys, setSelectedKeys] = useState<Selection>(new Set());
  const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({
    column: "name",
    direction: "ascending",
  });

  const demoRows = [
    { id: 1, name: "Super Hiper Admin", role: "SuperHiperAdmin", email: "admin@bot.local", status: "Ativo" },
    { id: 2, name: "Operador Comercial", role: "Admin", email: "operador@empresa.com", status: "Ativo" },
    { id: 3, name: "Conta Teste 48h", role: "Operador Teste", email: "teste@degustacao.com", status: "Pausado" },
  ];

  return (
    <Table>
      <Table.ScrollContainer>
        <Table.Content
          aria-label="Tabela de Usuários HeroUI"
          className="min-w-[650px]"
          selectedKeys={selectedKeys}
          selectionMode="multiple"
          sortDescriptor={sortDescriptor}
          onSelectionChange={setSelectedKeys}
          onSortChange={setSortDescriptor}
        >
          <Table.Header>
            <Table.Column className="pe-0">
              <Checkbox aria-label="Selecionar todos" slot="selection">
                <Checkbox.Content>
                  <Checkbox.Control>
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                </Checkbox.Content>
              </Checkbox>
            </Table.Column>
            <Table.Column allowsSorting id="name">Membro</Table.Column>
            <Table.Column allowsSorting id="role">Função / Permissão</Table.Column>
            <Table.Column allowsSorting id="status">Status</Table.Column>
            <Table.Column className="text-end">Ações</Table.Column>
          </Table.Header>
          <Table.Body>
            {demoRows.map((user) => (
              <Table.Row key={user.id} id={user.id}>
                <Table.Cell className="pe-0">
                  <Checkbox aria-label={`Selecionar ${user.name}`} slot="selection" variant="secondary">
                    <Checkbox.Content>
                      <Checkbox.Control>
                        <Checkbox.Indicator />
                      </Checkbox.Control>
                    </Checkbox.Content>
                  </Checkbox>
                </Table.Cell>
                <Table.Cell>
                  <div className="flex items-center gap-2.5">
                    <Avatar size="sm">
                      <Avatar.Fallback className="bg-[var(--accent)] text-white font-bold text-xs">
                        {user.name.substring(0, 2).toUpperCase()}
                      </Avatar.Fallback>
                    </Avatar>
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">{user.name}</span>
                      <span className="text-[10px] text-slate-400">{user.email}</span>
                    </div>
                  </div>
                </Table.Cell>
                <Table.Cell className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                  {user.role}
                </Table.Cell>
                <Table.Cell>
                  <Chip color={statusColorMap[user.status] || 'default'} size="sm" variant="soft">
                    {user.status}
                  </Chip>
                </Table.Cell>
                <Table.Cell className="text-end">
                  <div className="flex items-center justify-end gap-1">
                    <Button isIconOnly size="sm" variant="tertiary" aria-label="Visualizar">
                      <Icon icon="gravity-ui:eye" className="size-4" />
                    </Button>
                    <Button isIconOnly size="sm" variant="tertiary" aria-label="Editar">
                      <Icon icon="gravity-ui:pencil" className="size-4" />
                    </Button>
                  </div>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}
