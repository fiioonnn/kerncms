"use client";

import { type ReactNode } from "react";
import { Button as CoreButton } from "@/components/ui/button";
import { Badge as CoreBadge, Card as CoreCard, CardContent, CardHeader } from "@/components/ui/display";
import { Field, Label, Input as CoreInput, Textarea as CoreTextarea } from "@/components/ui/field";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Select as CoreSelect, type SelectItem } from "@/components/ui/select";
import { Switch as CoreSwitch } from "@/components/ui/toggles";

type Children = { children: ReactNode };
type TextProps = { label: string; value: string; onChange: (value: string) => void; placeholder?: string; maxLength?: number };

export function Stack({ children }: Children) {
  return <div className="grid min-w-0 gap-4">{children}</div>;
}

export function Row({ children }: Children) {
  return <div className="flex flex-wrap items-center justify-between gap-3">{children}</div>;
}

export function Card({ title, description, action, children }: Partial<Children> & { title: string; description?: string; action?: ReactNode }) {
  return <CoreCard><CardHeader title={title} description={description} action={action} /><CardContent>{children}</CardContent></CoreCard>;
}

export function Button({ children, onClick, disabled, variant }: Children & { onClick: () => void; disabled?: boolean; variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  return <CoreButton type="button" onClick={onClick} disabled={disabled} variant={variant}>{children}</CoreButton>;
}

export function Badge({ children, tone }: Children & { tone?: "neutral" | "accent" | "success" | "warning" | "danger" }) {
  return <CoreBadge tone={tone}>{children}</CoreBadge>;
}

export function Input({ label, value, onChange, placeholder, maxLength }: TextProps) {
  return <Field><Label>{label}</Label><CoreInput value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} maxLength={maxLength} /></Field>;
}

export function Textarea({ label, value, onChange, placeholder, maxLength }: TextProps) {
  return <Field><Label>{label}</Label><CoreTextarea value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} maxLength={maxLength} /></Field>;
}

export function Select({ label, value, items, onChange }: TextProps & { items: SelectItem[] }) {
  return <CoreSelect label={label} value={value} items={items} onValueChange={onChange} />;
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <CoreSwitch label={label} checked={checked} onCheckedChange={onChange} />;
}

export function Modal({ open, onOpenChange, title, description, children, footer }: Children & {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; footer?: ReactNode;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent title={title} description={description} footer={footer}><Stack>{children}</Stack></DialogContent>
  </Dialog>;
}
