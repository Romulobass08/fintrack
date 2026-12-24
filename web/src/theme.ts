import { createGlobalStyle } from 'styled-components'

export const theme = {
  bg: '#f3f7f5',
  surface: '#ffffff',
  ink: '#152923',
  muted: '#4e625a',
  line: '#d7e0d9',
  brand: '#087957',
  hover: '#065d43',
  dark: '#142b27',
  accent: '#e0f2d9',
  danger: '#9d272c',
  dangerBg: '#fff1ef',
  radius: '14px',
  font: '"Segoe UI", system-ui, sans-serif',
}

declare module 'styled-components' {
  export interface DefaultTheme extends Readonly<typeof theme> {}
}

export const GlobalStyle = createGlobalStyle`
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: ${({ theme }) => theme.bg};
    color: ${({ theme }) => theme.ink};
    font-family: ${({ theme }) => theme.font};
    line-height: 1.55;
  }
  h1, h2, p { margin: 0; }
  h1 { line-height: 1.12; letter-spacing: -.04em; }
  button, input { font: inherit; }
  a { color: ${({ theme }) => theme.brand}; text-underline-offset: 3px; }
  :focus-visible { outline: 3px solid #528a72; outline-offset: 3px; }
`
