import { useEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { X, Minus, Plus, ChevronDown } from 'lucide-react'
export function Icon({
  title,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button type="button" className={'icon ' + className} title={title} aria-label={title} {...rest}>
      {children}
    </button>
  )
}
export function Step({
  label,
  value,
  step,
  min,
  max,
  onChange,
  children,
}: {
  label: string
  value: number
  step: number
  min: number
  max: number
  onChange: (n: number) => void
  children: ReactNode
}) {
  return (
    <div className="step">
      <Icon title={'Redueix · ' + label} disabled={value <= min} onClick={() => onChange(value - step)}>
        <Minus />
      </Icon>
      {children}
      <Icon title={'Augmenta · ' + label} disabled={value >= max} onClick={() => onChange(value + step)}>
        <Plus />
      </Icon>
    </div>
  )
}
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    window.dispatchEvent(new Event('cantus-dialog'))
    return () => {
      el.close()
      window.dispatchEvent(new Event('cantus-dialog'))
    }
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      onClick={(e) => {
        if (e.currentTarget === e.target) onClose()
      }}
    >
      <div className="modal">
        <div className="row">
          <h2>{title}</h2>
          <Icon title="Tanca" onClick={onClose}>
            <X />
          </Icon>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Select({
  value,
  onChange,
  list,
  label,
}: {
  value: string
  onChange: (s: string) => void
  list: string[]
  label: string
}) {
  return (
    <div className="select">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {list.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <ChevronDown />
    </div>
  )
}
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 42 46" fill="currentColor" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const y = [19, 12, 6, 0, 6, 12, 19][i],
          end = 43 - Math.abs(3 - i) * 2.8
        return <path key={i} d={'M' + (1 + 6 * i) + ' ' + (y + 2) + 'l4 -2V' + (end - 4) + 'l-2 4 -2 -4Z'} />
      })}
    </svg>
  )
}
// Petites estampes del cançoner. Totes es dibuixen localment.
export function Cover({ i }: { i: number }) {
  const [sky, sun, far, mid, ink] = [
    ['#f3e5b9', '#ebb751', '#bec39a', '#839c76', '#315b4a'],
    ['#c5dae0', '#fff3cb', '#99b9c3', '#73999c', '#385e71'],
    ['#f7d8b6', '#ee9966', '#dcb07c', '#ba7552', '#774937'],
    ['#deead6', '#f8e6ab', '#a7bc8d', '#65917c', '#295b4e'],
    ['#dcd7e7', '#f9edc9', '#bbb0ce', '#8d80a0', '#594c72'],
    ['#f5e1b4', '#fff4d9', '#e7ba77', '#c88750', '#885037'],
    ['#ceddd6', '#fff5d5', '#a4b9ad', '#779489', '#35594e'],
    ['#f5dade', '#fff0ca', '#d6a8a2', '#ba7970', '#804854'],
  ][i]
  return (
    <svg className="cover" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill={sky} />
      {i !== 4 && i !== 1 && (
        <circle cx={i === 2 ? 36 : 20} cy={i === 3 ? 19 : 22} r={i === 2 ? 16 : 11} fill={sun} />
      )}
      {i === 1 && (
        <path
          d="M9 10Q23 11 31 24Q35 13 53 7Q48 18 42 23L52 21L44 26Q37 34 31 33L23 38L17 35L24 30Q13 24 9 10"
          fill="#fffff4"
        />
      )}
      {i === 4 && <path d="M32 2L34 16L45 18L34 20L32 39L30 20L19 18L30 16Z" fill={ink} />}
      <path d="M0 39Q8 38 18 32L29 37L43 28L64 36V64H0" fill={far} />
      <path d="M0 45Q23 34 45 45L64 36V64H0Z" fill={mid} />
      <path d={'M0 ' + (i % 2 ? 54 : 45) + 'Q25 54 64 ' + (i % 2 ? 42 : 53) + 'V64H0Z'} fill={ink} />
      {(i === 0 || i === 4) && (
        <g>
          <path fill={ink} d="M34 22l5-12 5 12v21H34Z" />
          <path fill={sky} d="M38 28v-4h2v4zm-12 8 8-7 14 9v8H26Z" />
          <path fill={ink} d="M24 37l10-10 15 10h-4L34 31l-7 6Zm8 9v-6a2 2 0 0 1 4 0v6Z" />
        </g>
      )}
      {(i === 5 || i === 7) && <path fill={ink} d="M36 9h3v9h8v3h-8v27h-3V21h-8v-3h8Z" />}
      {(i === 3 || i === 6) && (
        <g stroke={ink} fill={ink} strokeWidth="1.6">
          {[20, 31, 42].map((x, j) => (
            <g
              key={x}
              transform={'translate(' + x + ' ' + (j === 1 ? 10 : 17) + ') rotate(' + (j - 1) * 15 + ')'}
            >
              <path d="M0 37V7" />
              {[5, 12, 19].map((y) => (
                <path key={y} d={'M0 ' + (y + 7) + 'q-6-2 -5-7q4 2 5 7q6-2 5-7q-4 2-5 7'} />
              ))}
            </g>
          ))}
        </g>
      )}
      {[3, 10, 53, 58].map((x, j) => (
        <path
          key={x}
          fill={ink}
          d={'M' + x + ' 54l3 -' + (j % 2 ? 19 : 26) + ' 3 ' + (j % 2 ? 19 : 26) + 'Z'}
        />
      ))}
      <path d="M34 46q-11 5-2 8t-6 10h12q7-6-3-10t0-8" fill={sky} opacity=".82" />
    </svg>
  )
}
