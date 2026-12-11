import type { RenderPalette } from '@/game/render/renderer';

function token(style: CSSStyleDeclaration, name: string, fallback: string): string {
  return style.getPropertyValue(name).trim() || fallback;
}

/**
 * Bridges CSS design tokens into the Canvas renderer. The renderer itself stays
 * DOM-free; only this app-layer adapter reads the computed style.
 */
export function readRenderPalette(): RenderPalette {
  const style = getComputedStyle(document.documentElement);

  return {
    background: token(style, '--bg-void', '#05070f'),
    grid: token(style, '--grid-line', '#1a2742'),
    border: token(style, '--cyan', '#38f2ff'),
    snakeHead: token(style, '--cyan', '#38f2ff'),
    snakeBody: token(style, '--violet', '#9b6bff'),
    snakeTail: token(style, '--bg-elevated', '#18233d'),
    eye: token(style, '--white-hot', '#ffffff'),
    apple: token(style, '--coral', '#ff5c7a'),
    leaf: token(style, '--lime', '#b8ff4a'),
    golden: token(style, '--amber', '#ffc94a'),
    prism: token(style, '--violet', '#9b6bff'),
    fragment: token(style, '--mint', '#7cffb2'),
    energy: token(style, '--white-hot', '#ffffff'),
    danger: token(style, '--danger', '#ff3355'),
    white: token(style, '--white-hot', '#ffffff'),
  };
}