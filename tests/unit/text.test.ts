import { describe, expect, it } from 'vitest'
import { isCorrect } from '../../src/lib/answer'
import { plainText, renderRich } from '../../src/lib/markdown'

describe('ocenianie wpisanej odpowiedzi', () => {
  it.each([
    ['ZOLC', 'żółć'], ['email', 'e-mail'], ['auto', 'samochód / auto'], ['wóz', 'samochód; wóz'], ['a / b', 'a / b'],
    ['kot domowy!', '**Kot**  domowy'], ['3.14', '3.14'], ['x2', '$x^2$'],
  ])('%s = %s', (a, b) => expect(isCorrect(a, b)).toBe(true))
  it.each([['', 'kot'], ['pies', 'kot'], ['5', '-5'], ['?', 'kot'], ['31.4', '3.14']])('%s ≠ %s', (a, b) => expect(isCorrect(a, b)).toBe(false))
})

describe('Markdown i wzory', () => {
  const math = (s: string) => renderRich(s).includes('class="katex"')
  it('„$5 i $10” zostaje tekstem', () => {
    expect(math('$5 i $10')).toBe(false)
    expect(plainText('$5 i $10')).toBe('$5 i $10')
  })
  it('$x^2$ to wzór', () => expect(math('Wzór $x^2$ tu')).toBe(true))
  it('$$...$$ to wzór blokowy', () => expect(renderRich('$$\n\\int x\n$$')).toContain('katex-display'))
  it('reguły spacji, cyfry i \\$', () => {
    for (const s of ['$ x$', '$x $', '$x$5', '\\$x$', '`$x$`']) expect(math(s), s).toBe(false)
    expect(renderRich('\\$x')).toContain('$x')
    expect(math('Cena $5, wzór $x$')).toBe(true)
  })
  it('formatowanie', () => {
    const h = renderRich('**a** *b* `c`\n\n- d')
    for (const t of ['<strong>', '<em>', '<code>', '<li>']) expect(h).toContain(t)
  })
  it('HTML i skrypty są pokazane jako tekst, nie wykonane', () => {
    const el = document.createElement('div')
    el.innerHTML = renderRich('<img src=x onerror=alert(1)><script>alert(1)</script> [x](javascript:alert(1)) <span data-m="0"></span> $\\href{javascript:alert(1)}{x}$')
    expect(el.querySelector('script,img,[onerror]')).toBeNull()
    expect([...el.querySelectorAll('a')].every((a) => !/javascript/i.test(a.getAttribute('href') ?? ''))).toBe(true)
    expect(el.textContent).toContain('<script>')
  })
  it('plainText usuwa znaczniki', () => expect(plainText('**a** i `b`\n- c')).toBe('a i b c'))
})
