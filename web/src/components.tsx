import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { styled } from 'styled-components'

export const Button = styled.button`
  min-height: 46px;
  padding: 10px 18px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: ${({ theme }) => theme.brand};
  color: white;
  font-weight: 650;
  cursor: pointer;
  &:hover { background: ${({ theme }) => theme.hover}; }
  &:disabled { opacity: .64; cursor: wait; }
`

const Field = styled.label`
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-weight: 600;
  input {
    min-height: 46px;
    padding: 10px 12px;
    border: 1px solid ${({ theme }) => theme.line};
    border-radius: 9px;
    color: ${({ theme }) => theme.ink};
    background: ${({ theme }) => theme.surface};
  }
`

export function Input({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <Field>{label}<input {...props} /></Field>
}

const Notice = styled.p`
  padding: 10px 12px;
  border-radius: 8px;
  color: ${({ theme }) => theme.danger};
  background: ${({ theme }) => theme.dangerBg};
`

export function ErrorMessage({ children }: { children: ReactNode }) {
  return <Notice role="alert">{children}</Notice>
}

export function Loading() {
  return <p role="status">Carregando sessão…</p>
}

const Dialog = styled.dialog`
  border: 1px solid ${({ theme }) => theme.line};
  border-radius: ${({ theme }) => theme.radius};
  padding: 24px;
  max-width: min(420px, calc(100% - 32px));
  color: ${({ theme }) => theme.ink};
  &::backdrop { background: #142b2799; }
  p { margin: 12px 0 20px; }
`

export const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
`

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <Dialog ref={ref} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); close() }}>
      <h2 id={titleId}>{title}</h2>
      {children}
    </Dialog>
  )
}
